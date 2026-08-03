import { Activation } from '@neat-evolution/core'
import type { StaticExecutor } from '@neat-evolution/executor'
import type { StepAgent } from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_ACHIEVEMENT_SCORE,
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_FITNESS_NORMALIZER_SCORE,
  ASTEROIDS_LEARNING_REWARD_SCALE,
  ASTEROIDS_POLICY_INPUT_COUNT,
  ASTEROIDS_RAM_SIZE,
  ASTEROIDS_SCENE_INPUT_COUNT,
  AsteroidsEnvironment,
  type AsteroidsStepInfo,
  asteroidsRawRewardToLearningReward,
  asteroidsReturnToFitness,
} from '../src/features/asteroids/AsteroidsEnvironment.js'
import {
  ASTEROIDS_LEGACY_POLICY_ENCODING,
  AsteroidsPolicyObservationEncoder,
  createAsteroidsPolicyInputPoints,
} from '../src/features/asteroids/AsteroidsPolicyObservation.js'
import {
  ASTEROIDS_FEATURES_PER_ASTEROID,
  ASTEROIDS_FEATURES_PER_PLAYER_MISSILE,
  ASTEROIDS_PLAYER_MISSILE_FEATURE_OFFSET,
  ASTEROIDS_PLAYFIELD_HEIGHT,
  ASTEROIDS_SHIP_FEATURE_COUNT,
  AsteroidsRamSceneEncoder,
  createAsteroidsSceneInputPoints,
  decodeAsteroidsRamScene,
} from '../src/features/asteroids/AsteroidsRamScene.js'
import {
  ASTEROIDS_DEVELOPMENT_SCORE_PROFILE,
  ASTEROIDS_STANDARD_SCORE_PROFILE,
  parseAsteroidsScoreProfile,
} from '../src/features/asteroids/AsteroidsScoreProfile.js'
import { AsteroidsWorldModel } from '../src/features/asteroids/AsteroidsWorldModel.js'
import { runAsteroidsBaselines } from '../src/features/asteroids/asteroidsBaselines.js'
import { runAsteroidsOracleCase } from '../src/features/asteroids/asteroidsOracle.js'
import { disposeALE, loadALEModule } from '../src/features/asteroids/loadALE.js'
import {
  createPolicyAlgorithmOptions,
  createPolicyPopulationOptions,
} from '../src/features/harness/createPolicyAlgorithmOptions.js'
import validationTrace from './fixtures/asteroids-ram-scene/trace.json' with {
  type: 'json',
}
import {
  ASTEROID_SPRITE_COLORS,
  expectEntitiesToMatchSprites,
  findColorComponents,
  findColorPixels,
  loadAsteroidsROMQuietly,
  PLAYER_MISSILE_SPRITE_COLOR,
  PLAYER_SPRITE_COLOR,
  roundObservation,
  screenDistance,
  screenSHA256,
  wrappedScreenDelta,
} from './support/asteroidsValidation.js'

describe('Asteroids ALE environment', () => {
  test('loads the official embedded ROM and expected minimal action set', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    const log = console.log
    const error = console.error
    console.log = () => {}
    console.error = () => {}
    try {
      ale.loadROM('/roms/asteroids.bin')
    } finally {
      console.log = log
      console.error = error
    }
    expect(ale.getMinimalActionSet()).toHaveLength(ASTEROIDS_ACTION_COUNT)
    expect(ale.getRAM()).toHaveLength(ASTEROIDS_RAM_SIZE)
    ;(ale as typeof ale & { delete?: () => void }).delete?.()
  })

  test('advertises the complete policy view and retains an explicit v4 control', () => {
    expect(new AsteroidsEnvironment().description).toEqual({
      inputs: ASTEROIDS_POLICY_INPUT_COUNT,
      outputs: ASTEROIDS_ACTION_COUNT,
    })
    expect(
      new AsteroidsEnvironment({
        observationEncoding: ASTEROIDS_LEGACY_POLICY_ENCODING,
      }).description
    ).toEqual({
      inputs: ASTEROIDS_SCENE_INPUT_COUNT,
      outputs: ASTEROIDS_ACTION_COUNT,
    })
    const points = createAsteroidsPolicyInputPoints()
    expect(points).toHaveLength(ASTEROIDS_POLICY_INPUT_COUNT)
    expect(new Set(points.map((point) => point.join(','))).size).toBe(
      ASTEROIDS_POLICY_INPUT_COUNT
    )
    expect(createAsteroidsSceneInputPoints()).toHaveLength(
      ASTEROIDS_SCENE_INPUT_COUNT
    )
  })

  test('separates linear score normalization from the achievement threshold', () => {
    expect(ASTEROIDS_FITNESS_NORMALIZER_SCORE).toBe(10_000)
    expect(ASTEROIDS_ACHIEVEMENT_SCORE).toBe(9_500)
    expect(asteroidsReturnToFitness(0)).toBe(0)
    expect(asteroidsReturnToFitness(1_000)).toBe(0.1)
    expect(asteroidsReturnToFitness(10_000)).toBe(1)
    expect(asteroidsReturnToFitness(ASTEROIDS_ACHIEVEMENT_SCORE)).toBe(0.95)
    expect(asteroidsReturnToFitness(ASTEROIDS_FITNESS_NORMALIZER_SCORE)).toBe(1)
    expect(asteroidsReturnToFitness(200_000)).toBe(1)
    expect(asteroidsReturnToFitness(10_000, 100_000)).toBe(0.1)
  })

  test('pairs development and standard scoring with their decision horizons', () => {
    expect(ASTEROIDS_DEVELOPMENT_SCORE_PROFILE).toMatchObject({
      maxEpisodeSteps: 4_096,
      fitnessNormalizerScore: 10_000,
      achievementScore: 9_500,
    })
    expect(ASTEROIDS_STANDARD_SCORE_PROFILE).toMatchObject({
      maxEpisodeSteps: 27_000,
      fitnessNormalizerScore: 100_000,
      achievementScore: 95_000,
    })
    expect(parseAsteroidsScoreProfile(undefined, 'development').name).toBe(
      'development'
    )
    expect(() => parseAsteroidsScoreProfile('unknown', 'smoke')).toThrow(
      'Unknown Asteroids fitness profile'
    )
  })

  test('preserves native point ratios in the PPO learning reward', () => {
    expect(ASTEROIDS_LEARNING_REWARD_SCALE).toBe(100)
    expect(asteroidsRawRewardToLearningReward(0)).toBe(0)
    expect(asteroidsRawRewardToLearningReward(20)).toBe(0.2)
    expect(asteroidsRawRewardToLearningReward(50)).toBe(0.5)
    expect(asteroidsRawRewardToLearningReward(100)).toBe(1)
    expect(asteroidsRawRewardToLearningReward(200)).toBe(2)
    expect(asteroidsRawRewardToLearningReward(1_000)).toBe(10)
  })

  test.each([
    'NEAT',
    'CPPN',
    'HyperNEAT',
  ] as const)('%s configures exactly one 14-way categorical actor', (algorithm) => {
    const options = createPolicyAlgorithmOptions({
      algorithm,
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: false,
      trainable: false,
      hiddenLayerSizes: [16, 16],
      inputPoints: createAsteroidsPolicyInputPoints(),
    })
    const genomeOptions = options.genomeOptions as Record<string, unknown>
    const outputActivation =
      algorithm === 'CPPN'
        ? genomeOptions.standaloneOutputActivation
        : genomeOptions.outputActivation
    expect(outputActivation).toEqual([
      [ASTEROIDS_ACTION_COUNT, Activation.Softmax],
    ])
  })

  test('NEAT PPO owns one grouped actor, one linear critic, and trainable biases', () => {
    const options = createPolicyAlgorithmOptions({
      algorithm: 'NEAT',
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: true,
      trainable: true,
    })
    expect(options.genomeOptions).toMatchObject({
      enableBackprop: true,
      useBias: true,
      outputActivation: [
        [ASTEROIDS_ACTION_COUNT, Activation.Softmax],
        [1, Activation.Linear],
      ],
    })
  })

  test('HyperNEAT PPO uses the backprop-safe root-CPPN profile', () => {
    const options = createPolicyAlgorithmOptions({
      algorithm: 'HyperNEAT',
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: true,
      trainable: true,
      hiddenLayerSizes: [16, 16],
      inputPoints: createAsteroidsPolicyInputPoints(),
    })
    const genomeOptions = options.genomeOptions as Record<string, unknown>
    const hiddenActivations = genomeOptions.hiddenActivations as Activation[]

    expect(genomeOptions).toMatchObject({
      enableBackprop: true,
      outputActivation: [
        [ASTEROIDS_ACTION_COUNT, Activation.Softmax],
        [1, Activation.Linear],
      ],
    })
    expect(hiddenActivations).toContain(Activation.Abs)
    expect(hiddenActivations).not.toContain(Activation.Step)
    expect(hiddenActivations).not.toContain(Activation.Square)
    expect(hiddenActivations).not.toContain(Activation.Exp)
  })

  test('ES-HyperNEAT PPO uses the backprop-safe root-CPPN profile', () => {
    const options = createPolicyAlgorithmOptions({
      algorithm: 'ES-HyperNEAT',
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: true,
      trainable: true,
      inputPoints: createAsteroidsPolicyInputPoints(),
    })
    const genomeOptions = options.genomeOptions as Record<string, unknown>
    const hiddenActivations = genomeOptions.hiddenActivations as Activation[]

    expect(genomeOptions).toMatchObject({ enableBackprop: true })
    expect(hiddenActivations).toContain(Activation.Abs)
    expect(hiddenActivations).not.toContain(Activation.Step)
    expect(hiddenActivations).not.toContain(Activation.Square)
    expect(hiddenActivations).not.toContain(Activation.Exp)
  })

  test('standalone CPPN PPO also excludes gradient-hostile activations', () => {
    const options = createPolicyAlgorithmOptions({
      algorithm: 'CPPN',
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: true,
      trainable: true,
    })
    const genomeOptions = options.genomeOptions as Record<string, unknown>
    const hiddenActivations = genomeOptions.hiddenActivations as Activation[]

    expect(genomeOptions.standaloneOutputActivation).toEqual([
      [ASTEROIDS_ACTION_COUNT, Activation.Softmax],
      [1, Activation.Linear],
    ])
    expect(hiddenActivations).toContain(Activation.Abs)
    expect(hiddenActivations).not.toContain(Activation.Step)
    expect(hiddenActivations).not.toContain(Activation.Square)
    expect(hiddenActivations).not.toContain(Activation.Exp)
  })

  test('policy variation controls isolate crossover and mutation boundaries', () => {
    expect(createPolicyPopulationOptions('standard', 8).options).toEqual({
      populationSize: 8,
    })
    expect(createPolicyPopulationOptions('asexual', 8).options).toEqual({
      populationSize: 8,
      asexualReproductionProbability: 1,
      interspeciesReproductionProbability: 0,
    })

    const stable = createPolicyAlgorithmOptions({
      algorithm: 'NEAT',
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: true,
      trainable: true,
      variation: 'learning-stable',
    })
    expect(stable.configData).toMatchObject({
      neat: {
        addNodeProbability: 0.03,
        addLinkProbability: 0.2,
        mutateLinkWeightProbability: 0.1,
        mutateLinkWeightSize: 0.03,
      },
    })
    expect(stable.genomeOptions).toMatchObject({
      mutateHiddenBiasProbability: 0.1,
      mutateHiddenBiasSize: 0.01,
      mutateOutputBiasProbability: 0.1,
      mutateOutputBiasSize: 0.01,
    })

    expect(
      createPolicyPopulationOptions('inheritance-only', 8).options
    ).toEqual({
      populationSize: 8,
      asexualReproductionProbability: 1,
      interspeciesReproductionProbability: 0,
      mutateOffspring: false,
    })
  })

  test('decodes packed TIA geometry before encoding relative velocity', () => {
    const encoder = new AsteroidsRamSceneEncoder()
    const first = emptyAsteroidsRam()
    first[60] = 64
    first[73] = 29
    first[74] = 41
    first[3] = 17
    first[21] = 231
    first[39] = 0

    const decoded = decodeAsteroidsRamScene(first)
    expect(decoded.player).toMatchObject({
      x: 84,
      y: 100,
      width: 5,
      height: 10,
      centerX: 86.5,
      centerY: 105,
    })
    expect(decoded.asteroids).toEqual([
      {
        slot: 0,
        x: 42,
        y: 58,
        width: 16,
        height: 28,
        centerX: 50,
        centerY: 72,
        size: 'large',
        sizeScale: 1,
      },
    ])
    expect(decoded.playerMissiles).toEqual([])

    const firstObservation = encoder.encode(first)
    expect(firstObservation).toHaveLength(ASTEROIDS_SCENE_INPUT_COUNT)
    expect(encoder.activeAsteroidCount).toBe(1)
    expect(firstObservation[0]).toBe(0)
    expect(firstObservation[1]).toBe(0)
    const populated = populatedAsteroidFeatures(firstObservation)
    expect(populated).toHaveLength(1)
    expect(populated[0]?.[0]).toBeGreaterThan(0.5)

    const second = Uint8Array.from(first)
    second[21] = 199
    const secondObservation = encoder.encode(second)
    const moved = populatedAsteroidFeatures(secondObservation)
    expect(moved[0]?.[2]).toBeGreaterThan(0)
  })

  test('emits asteroid size and both player-missile slots', () => {
    const encoder = new AsteroidsRamSceneEncoder()
    const first = emptyAsteroidsRam()
    first[60] = 64
    first[73] = 29
    first[74] = 41
    first[3] = 17
    first[21] = 231
    first[39] = 32
    first[84] = 29
    first[87] = 40
    first[90] = 0x42

    const scene = decodeAsteroidsRamScene(first)
    expect(scene.asteroids[0]).toMatchObject({
      size: 'medium',
      sizeScale: 0.5,
      width: 8,
      height: 15,
    })
    expect(scene.playerMissiles).toEqual([
      {
        slot: 1,
        x: 85,
        y: 97,
        width: 1,
        height: 2,
        centerX: 85,
        centerY: 97.5,
      },
    ])
    expect(scene.playerMissileLifetimes).toEqual([0, 0x42])

    const firstObservation = encoder.encode(first)
    const asteroidFeatures = populatedAsteroidFeatures(firstObservation)
    expect(asteroidFeatures[0]?.[4]).toBe(0.5)
    const missileOffset =
      ASTEROIDS_PLAYER_MISSILE_FEATURE_OFFSET +
      ASTEROIDS_FEATURES_PER_PLAYER_MISSILE
    expect(firstObservation[missileOffset]).toBe(1)
    expect(firstObservation[missileOffset + 1]).toBeGreaterThan(0.9)
    expect(firstObservation[missileOffset + 3]).toBe(0)
    expect(firstObservation[missileOffset + 4]).toBe(0)

    const second = Uint8Array.from(first)
    second[87] = 36
    const secondObservation = encoder.encode(second)
    expect(secondObservation[missileOffset + 4]).toBeGreaterThan(0)
  })

  test('matches decoded RAM entities to independently rendered ALE sprites', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', 1234)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', false)
    loadAsteroidsROMQuietly(ale)
    try {
      ale.resetGame()
      for (let frame = 0; frame < 30; frame++) ale.act(0)
      ale.act(1)
      for (let frame = 0; frame < 30; frame++) ale.act(0)

      expect(ale.getFrameNumber()).toBe(61)
      const frame61 = validationTrace.captures.find(
        (capture) => capture.frame === 61
      )
      if (frame61 == null) throw new Error('Expected frame 61 fixture')
      const frame61RAM = Uint8Array.from(ale.getRAM())
      const frame61RGB = ale.getScreenRGB()
      expect(Array.from(frame61RAM)).toEqual(frame61.ram)
      expect(screenSHA256(frame61RGB)).toBe(frame61.screenSHA256)
      const fixtureEncoder = new AsteroidsRamSceneEncoder()
      const worldModel = new AsteroidsWorldModel()
      const policyEncoder = new AsteroidsPolicyObservationEncoder()
      expect(roundObservation(fixtureEncoder.encode(frame61RAM))).toEqual(
        frame61.observation
      )
      const asteroidScene = decodeAsteroidsRamScene(frame61RAM)
      const tracked61 = worldModel.observe({
        scene: asteroidScene,
        emulatorFrame: 61,
        decisionIndex: 0,
        rawReward: 0,
        lives: ale.lives(),
      }).state
      const asteroidSprites = findColorComponents(
        frame61RGB,
        ASTEROID_SPRITE_COLORS
      )
      expect(asteroidScene.asteroids).toHaveLength(4)
      expect(asteroidSprites).toHaveLength(4)
      expectEntitiesToMatchSprites(asteroidScene.asteroids, asteroidSprites)

      ale.act(0)
      expect(ale.getFrameNumber()).toBe(62)
      const frame62 = validationTrace.captures.find(
        (capture) => capture.frame === 62
      )
      if (frame62 == null) throw new Error('Expected frame 62 fixture')
      const frame62RAM = Uint8Array.from(ale.getRAM())
      const frame62RGB = ale.getScreenRGB()
      expect(Array.from(frame62RAM)).toEqual(frame62.ram)
      expect(screenSHA256(frame62RGB)).toBe(frame62.screenSHA256)
      expect(roundObservation(fixtureEncoder.encode(frame62RAM))).toEqual(
        frame62.observation
      )
      const playerScene = decodeAsteroidsRamScene(frame62RAM)
      const tracked62 = worldModel.observe({
        scene: playerScene,
        emulatorFrame: 62,
        decisionIndex: 0,
        rawReward: 0,
        lives: ale.lives(),
      }).state
      const player = playerScene.player
      if (player == null)
        throw new Error('Expected a rendered Asteroids player')
      const playerSprites = findColorComponents(frame62RGB, [
        PLAYER_SPRITE_COLOR,
      ])
      expect(playerSprites).toHaveLength(1)
      expectEntitiesToMatchSprites([player], playerSprites)

      ale.act(0)
      expect(ale.getFrameNumber()).toBe(63)
      const frame63 = validationTrace.captures.find(
        (capture) => capture.frame === 63
      )
      if (frame63 == null) throw new Error('Expected frame 63 fixture')
      const frame63RAM = Uint8Array.from(ale.getRAM())
      const frame63RGB = ale.getScreenRGB()
      expect(Array.from(frame63RAM)).toEqual(frame63.ram)
      expect(screenSHA256(frame63RGB)).toBe(frame63.screenSHA256)
      expect(roundObservation(fixtureEncoder.encode(frame63RAM))).toEqual(
        frame63.observation
      )
      const movedAsteroidScene = decodeAsteroidsRamScene(frame63RAM)
      const tracked63 = worldModel.observe({
        scene: movedAsteroidScene,
        emulatorFrame: 63,
        decisionIndex: 0,
        rawReward: 0,
        lives: ale.lives(),
      }).state
      const movedAsteroidSprites = findColorComponents(
        frame63RGB,
        ASTEROID_SPRITE_COLORS
      )
      expectEntitiesToMatchSprites(
        movedAsteroidScene.asteroids,
        movedAsteroidSprites
      )
      expect(tracked63.asteroids.map(({ id }) => id)).toEqual(
        tracked62.asteroids.map(({ id }) => id)
      )
      expect(tracked62.asteroids.map(({ id }) => id)).toEqual(
        tracked61.asteroids.map(({ id }) => id)
      )
      const trackedObservation = policyEncoder.encode(tracked63)
      expect(trackedObservation).toHaveLength(ASTEROIDS_POLICY_INPUT_COUNT)
      expect(Array.from(trackedObservation).every(Number.isFinite)).toBe(true)
      expect(
        tracked63.asteroids.some(({ vx, vy }) => vx !== 0 || vy !== 0)
      ).toBe(true)
      expect(
        populatedAsteroidFeatures(Float64Array.from(frame63.observation)).some(
          (features) => features[3] !== 0
        )
      ).toBe(true)

      for (let frame = 0; frame < 20; frame++) {
        ale.act(3)
        if (((ale.getRAM()[60] as number) & 0x0f) === 14) break
      }
      const rotatedScene = decodeAsteroidsRamScene(ale.getRAM())
      expect((ale.getRAM()[60] as number) & 0x0f).toBe(14)
      expect(Math.sin(rotatedScene.heading)).toBeGreaterThan(0)
      expect(-Math.cos(rotatedScene.heading)).toBeLessThan(0)
      const rotatedPlayer = rotatedScene.player
      if (rotatedPlayer == null) {
        throw new Error('Expected the rotated Asteroids player')
      }
      const playerPixels = findColorPixels(
        ale.getScreenRGB(),
        PLAYER_SPRITE_COLOR
      )
      const topY = Math.min(...playerPixels.map((pixel) => pixel.y))
      const tipPixels = playerPixels.filter((pixel) => pixel.y === topY)
      expect(tipPixels).not.toHaveLength(0)
      expect(
        tipPixels.reduce((sum, pixel) => sum + pixel.x, 0) / tipPixels.length
      ).toBeGreaterThan(rotatedPlayer.centerX)
    } finally {
      disposeALE(ale)
    }
  })

  test('matches a decoded player missile to real rendered ALE pixels', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', 1234)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', false)
    loadAsteroidsROMQuietly(ale)
    const encoder = new AsteroidsRamSceneEncoder()
    try {
      ale.resetGame()
      for (let frame = 1; frame <= 20; frame++) {
        ale.act(frame === 20 ? 1 : 0)
      }
      const firstRAM = Uint8Array.from(ale.getRAM())
      const firstScene = decodeAsteroidsRamScene(firstRAM)
      const firstObservation = encoder.encode(firstRAM)
      expect(firstScene.playerMissiles).toHaveLength(1)
      const missile = firstScene.playerMissiles[0]
      if (missile == null) throw new Error('Expected a rendered player missile')
      const pixels = findColorPixels(
        ale.getScreenRGB(),
        PLAYER_MISSILE_SPRITE_COLOR
      )
      expect(pixels).toEqual([
        { x: missile.x, y: missile.y },
        { x: missile.x, y: missile.y + 1 },
      ])
      const missileOffset =
        ASTEROIDS_PLAYER_MISSILE_FEATURE_OFFSET +
        missile.slot * ASTEROIDS_FEATURES_PER_PLAYER_MISSILE
      expect(firstObservation[missileOffset]).toBe(1)

      ale.act(0)
      ale.act(0)
      const movedRAM = Uint8Array.from(ale.getRAM())
      const movedScene = decodeAsteroidsRamScene(movedRAM)
      const movedMissile = movedScene.playerMissiles[0]
      if (movedMissile == null) throw new Error('Expected a moving missile')
      expect(movedMissile.y).toBe(missile.y - 8)
      const movedObservation = encoder.encode(movedRAM)
      expect(movedObservation[missileOffset + 4]).toBeGreaterThan(0)
    } finally {
      disposeALE(ale)
    }
  })

  test('decodes edge-triggered fire readiness from the real two-slot controller', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', 1234)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', false)
    loadAsteroidsROMQuietly(ale)
    const model = new AsteroidsWorldModel()
    try {
      ale.resetGame()
      ale.act(0)
      const ready = decodeAsteroidsRamScene(ale.getRAM())
      const readyState = model.observe({
        scene: ready,
        emulatorFrame: ale.getFrameNumber(),
        decisionIndex: 0,
        rawReward: 0,
        lives: ale.lives(),
      }).state
      expect(ready).toMatchObject({
        fireInputArmed: true,
        freePlayerMissileSlots: 2,
      })
      expect(readyState.shipLifecycle.fireControl.available).toBe(true)

      ale.act(1)
      const fired = decodeAsteroidsRamScene(ale.getRAM())
      expect(fired.playerMissiles).toHaveLength(1)
      expect(fired).toMatchObject({
        fireInputArmed: false,
        freePlayerMissileSlots: 1,
      })
      ale.act(1)
      expect(decodeAsteroidsRamScene(ale.getRAM()).playerMissiles).toHaveLength(
        1
      )

      ale.act(0)
      ale.act(0)
      const released = decodeAsteroidsRamScene(ale.getRAM())
      const releasedState = model.observe({
        scene: released,
        emulatorFrame: ale.getFrameNumber(),
        decisionIndex: 1,
        rawReward: 0,
        lives: ale.lives(),
      }).state
      expect(released).toMatchObject({
        fireInputArmed: true,
        freePlayerMissileSlots: 1,
      })
      expect(releasedState.shipLifecycle.fireControl.available).toBe(true)

      ale.act(1)
      const full = decodeAsteroidsRamScene(ale.getRAM())
      const fullState = model.observe({
        scene: full,
        emulatorFrame: ale.getFrameNumber(),
        decisionIndex: 2,
        rawReward: 0,
        lives: ale.lives(),
      }).state
      expect(full.playerMissiles).toHaveLength(2)
      expect(full).toMatchObject({
        fireInputArmed: false,
        freePlayerMissileSlots: 0,
      })
      expect(fullState.shipLifecycle.fireControl.available).toBe(false)
    } finally {
      disposeALE(ale)
    }
  })

  test('keeps the real ship trajectory continuous across vertical wrap', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', 7)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', false)
    loadAsteroidsROMQuietly(ale)
    const encoder = new AsteroidsRamSceneEncoder()
    let previousY: number | undefined
    let sawHighByte = false
    let largestWrappedStep = 0
    let frame156Player: { centerX: number; centerY: number } | undefined
    try {
      ale.resetGame()
      for (let frame = 1; frame <= 156; frame++) {
        const action = frame <= 30 ? 0 : frame <= 100 ? 2 : 0
        ale.act(action)
        const ram = Uint8Array.from(ale.getRAM())
        const scene = decodeAsteroidsRamScene(ram)
        const player = scene.player
        if (player == null) continue
        const observation = encoder.encode(ram)
        if (frame >= 130) {
          sawHighByte ||= (ram[74] as number) >= 0x80
          expect(observation[1]).toBeGreaterThanOrEqual(0)
          if (previousY != null) {
            largestWrappedStep = Math.max(
              largestWrappedStep,
              Math.abs(
                wrappedScreenDelta(
                  previousY,
                  player.centerY,
                  ASTEROIDS_PLAYFIELD_HEIGHT
                )
              )
            )
          }
          previousY = player.centerY
        }
        if (frame === 156) frame156Player = player
      }

      expect(sawHighByte).toBe(true)
      expect(largestWrappedStep).toBeLessThanOrEqual(4)
      if (frame156Player == null) {
        throw new Error('Expected the post-wrap Asteroids player')
      }
      const playerSprites = findColorComponents(ale.getScreenRGB(), [
        PLAYER_SPRITE_COLOR,
      ])
      expect(playerSprites).toHaveLength(1)
      expectEntitiesToMatchSprites([frame156Player], playerSprites)
    } finally {
      disposeALE(ale)
    }
  })

  test('validates a scored split, life loss, and respawn in a real trace', async () => {
    const module = await loadALEModule()
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', 2026)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', false)
    loadAsteroidsROMQuietly(ale)
    const encoder = new AsteroidsRamSceneEncoder()
    const worldModel = new AsteroidsWorldModel()
    let actionState = 123_456_789
    let totalReward = 0
    let splitScene: ReturnType<typeof decodeAsteroidsRamScene> | undefined
    let splitRGB: Uint8ClampedArray | undefined
    let deathObservation: Float64Array | undefined
    let respawnScene: ReturnType<typeof decodeAsteroidsRamScene> | undefined
    let respawnObservation: Float64Array | undefined
    let sawCollisionPhase = false
    let sawDestroyedTransition = false
    let sawSafeReentryWait = false
    let shipCollisionSourceId: number | undefined
    let attributedReward = 0
    let unattributedReward = 0
    let attributedHits = 0
    try {
      ale.resetGame()
      for (let frame = 1; frame <= 1_943; frame++) {
        actionState = (Math.imul(actionState, 1_664_525) + 1_013_904_223) >>> 0
        const frameReward = ale.act(actionState % ASTEROIDS_ACTION_COUNT)
        totalReward += frameReward
        const ram = Uint8Array.from(ale.getRAM())
        const scene = decodeAsteroidsRamScene(ram)
        const observation = encoder.encode(ram)
        const worldStep = worldModel.observe({
          scene,
          emulatorFrame: frame,
          decisionIndex: frame,
          rawReward: frameReward,
          lives: ale.lives(),
        })
        for (const event of worldStep.events) {
          if (event.type === 'target_hit') {
            expect(event).toMatchObject({
              projectileSlot: expect.any(Number),
              targetSlot: expect.any(Number),
              evidence: 'ram',
              confidence: 1,
            })
            attributedReward += event.reward
            attributedHits++
          } else if (event.type === 'reward_unattributed') {
            unattributedReward += event.unattributedReward
          }
        }
        if (frame === 371) {
          splitScene = scene
          splitRGB = Uint8ClampedArray.from(ale.getScreenRGB())
        }
        if (frame === 1_684) {
          expect(ale.lives()).toBe(3)
          expect(scene.player).toBeUndefined()
          deathObservation = observation
          expect(worldStep.state.shipLifecycle).toMatchObject({
            phase: 'reentry-delay',
            reentryReason: 'collision',
            phaseTimer: 63,
          })
          sawDestroyedTransition = worldStep.events.some(
            ({ type }) => type === 'ship_destroyed'
          )
          expect(worldStep.events).toContainEqual(
            expect.objectContaining({
              type: 'ship_destroyed',
              sourceType: 'asteroid',
              sourceId: shipCollisionSourceId,
              evidence: 'ram',
            })
          )
        }
        if (frame === 1_673) {
          expect(worldStep.state.shipLifecycle).toMatchObject({
            phase: 'exploding',
            reentryReason: 'collision',
            phaseTimer: 128,
          })
          sawCollisionPhase = worldStep.events.some(
            ({ type }) => type === 'ship_hit'
          )
          const shipHit = worldStep.events.find(
            ({ type }) => type === 'ship_hit'
          )
          expect(shipHit).toEqual(
            expect.objectContaining({
              sourceType: 'asteroid',
              sourceId: expect.any(Number),
              evidence: 'ram',
              confidence: 1,
            })
          )
          if (shipHit?.type === 'ship_hit') {
            shipCollisionSourceId = shipHit.sourceId
          }
        }
        if (frame === 1_810) {
          expect(worldStep.state.shipLifecycle).toMatchObject({
            phase: 'waiting-for-safe-reentry',
            reentryReason: 'collision',
            phaseTimer: 0,
          })
          sawSafeReentryWait = true
        }
        if (frame === 1_943) {
          expect(ale.lives()).toBe(3)
          respawnScene = scene
          respawnObservation = observation
          expect(worldStep.state.shipLifecycle).toMatchObject({
            phase: 'active',
            reentryReason: undefined,
            phaseTimer: 0,
          })
        }
      }

      expect(totalReward).toBe(680)
      expect(attributedHits).toBe(12)
      expect(attributedReward).toBe(630)
      expect(unattributedReward).toBe(50)
      expect(attributedReward + unattributedReward).toBe(totalReward)
      expect(sawCollisionPhase).toBe(true)
      expect(sawDestroyedTransition).toBe(true)
      expect(sawSafeReentryWait).toBe(true)
      if (splitScene == null || splitRGB == null) {
        throw new Error('Expected the scored split fixture')
      }
      const mediumAsteroid = splitScene.asteroids.find(
        (asteroid) => asteroid.slot === 8
      )
      expect(mediumAsteroid).toMatchObject({
        width: 8,
        height: 15,
        size: 'medium',
        sizeScale: 0.5,
      })
      if (mediumAsteroid == null) {
        throw new Error('Expected the split medium asteroid')
      }
      const splitSprites = findColorComponents(splitRGB, ASTEROID_SPRITE_COLORS)
      expect(
        Math.min(
          ...splitSprites.map((sprite) =>
            screenDistance(mediumAsteroid, sprite)
          )
        )
      ).toBeLessThanOrEqual(3)

      expect(
        Array.from(deathObservation ?? []).every((value) => value === 0)
      ).toBe(true)
      expect(respawnScene?.player).toBeDefined()
      expect(respawnObservation?.[0]).toBe(0)
      expect(respawnObservation?.[1]).toBe(0)
      expect(Array.from(respawnObservation ?? []).every(Number.isFinite)).toBe(
        true
      )
    } finally {
      disposeALE(ale)
    }
  })

  test('records a distinct deterministic ALE seed for every shared game', async () => {
    const telemetry: Record<string, unknown> = {}
    const executor: StaticExecutor = {
      forward: () => new Float64Array(ASTEROIDS_ACTION_COUNT),
      forwardBatch: (batch) =>
        batch.map(() => new Float64Array(ASTEROIDS_ACTION_COUNT)),
    }
    const environment = new AsteroidsEnvironment({
      episodes: 3,
      maxEpisodeSteps: 1,
      maxNoops: 0,
    })

    await environment.evaluateAsync(executor, {
      rng: createRNG('asteroids-shared-seed-test'),
      recordTelemetry(_executor, key, value) {
        telemetry[key] = value
      },
    })

    const seedPack = telemetry['asteroids.seedPack'] as
      | {
          episodes?: Array<{
            aleSeed?: number
            decisions?: number
            emulatorFrames?: number
            terminalReason?: string
          }>
        }
      | undefined
    const aleSeeds = seedPack?.episodes?.map((episode) => episode.aleSeed)
    expect(aleSeeds).toHaveLength(3)
    expect(new Set(aleSeeds).size).toBe(3)
    expect(seedPack?.episodes?.map((episode) => episode.decisions)).toEqual([
      1, 1, 1,
    ])
    expect(
      seedPack?.episodes?.map((episode) => episode.emulatorFrames)
    ).toEqual([4, 4, 4])
    expect(
      seedPack?.episodes?.every(
        (episode) => episode.terminalReason === 'decision-cap'
      )
    ).toBe(true)
    expect(telemetry['asteroids.decisionCapTruncations']).toBe(3)
    expect(telemetry['asteroids.naturalTerminations']).toBe(0)
  })

  test('exposes frame-resolved projectile attribution to the trainer hook', async () => {
    const stepInfo: AsteroidsStepInfo[] = []
    const agent: StepAgent = {
      act() {
        const action = new Float64Array(ASTEROIDS_ACTION_COUNT)
        action[1] = 1
        return action
      },
      completeStep(outcome) {
        stepInfo.push(outcome.info as AsteroidsStepInfo)
      },
      startEpisode() {},
      endEpisode() {},
      finalize() {},
    }
    const environment = new AsteroidsEnvironment(
      {
        episodes: 1,
        maxEpisodeSteps: 32,
        frameSkip: 4,
        maxNoops: 0,
      },
      { createAgent: () => agent }
    )

    await environment.evaluateAsync({
      forward: () => new Float64Array(ASTEROIDS_ACTION_COUNT),
      forwardBatch: () => [],
    })

    const events = stepInfo.flatMap(({ events }) => events)
    const fired = new Map(
      events
        .filter((event) => event.type === 'player_projectile_fired')
        .map((event) => [event.projectileId, event.firedDecisionIndex])
    )
    expect(fired.size).toBeGreaterThan(0)
    for (const event of events) {
      if (
        event.type !== 'target_hit' &&
        event.type !== 'player_projectile_expired' &&
        event.type !== 'player_projectile_unresolved'
      ) {
        continue
      }
      expect(fired.get(event.projectileId)).toBe(event.firedDecisionIndex)
    }
    expect(
      stepInfo.every(({ events, attribution }) =>
        events.every((event) =>
          event.type === 'target_hit' ||
          event.type === 'player_projectile_expired' ||
          event.type === 'player_projectile_unresolved'
            ? attribution.originatingDecisionIndices.includes(
                event.firedDecisionIndex
              )
            : true
        )
      )
    ).toBe(true)
  })

  test('reports no-op and random controls on a shared held-out suite', async () => {
    const baselines = await runAsteroidsBaselines({
      seed: 'asteroids-baseline-test',
      episodes: 2,
      maxEpisodeSteps: 1,
      frameSkip: 4,
      maxNoops: 0,
    })

    expect(Number.isFinite(baselines.noopRawReturn)).toBe(true)
    expect(Number.isFinite(baselines.randomRawReturn)).toBe(true)
    expect(baselines.noopFitness).toBe(
      asteroidsReturnToFitness(baselines.noopRawReturn)
    )
    expect(baselines.randomFitness).toBe(
      asteroidsReturnToFitness(baselines.randomRawReturn)
    )
  })

  test('selects generation champions on one common post-run validation pack', async () => {
    const result = await runAsteroidsOracleCase({
      algorithm: 'NEAT',
      mode: 'vanilla',
      seed: 'asteroids-validation-selection-test',
      iterations: 1,
      populationSize: 2,
      initialMutations: 0,
      episodes: 1,
      validationEpisodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 1,
      maxNoops: 0,
      threadCount: 1,
      taskCount: 2,
      stopOnTarget: false,
    })

    expect(result.validationSelection.candidates).toHaveLength(2)
    expect(
      result.validationSelection.candidates.map(({ generation }) => generation)
    ).toEqual([0, 1])
    expect(result.validationSelection.generation).toBe(0)
    expect(result.firstTargetGeneration).toBeNull()
  })

  test.each([
    'HyperNEAT',
    'ES-HyperNEAT',
    'DES-HyperNEAT',
  ] as const)('%s completes a Lamarckian PPO topology epoch', async (algorithm) => {
    const result = await runAsteroidsOracleCase({
      algorithm,
      mode: 'ppo-lamarckian',
      seed: `asteroids-test:${algorithm}`,
      iterations: 0,
      populationSize: 1,
      initialMutations: 0,
      episodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 8,
      maxNoops: 0,
      threadCount: 1,
      taskCount: 1,
      contextSampling: algorithm === 'ES-HyperNEAT',
    })

    expect(result.status).toBe('completed')
    expect(result.selectionAttribution).toEqual({
      playerProjectilesFired: expect.any(Number),
      attributedTargetHits: expect.any(Number),
      wastedPlayerProjectiles: expect.any(Number),
      unattributedPositiveReward: expect.any(Number),
      unresolvedPlayerProjectiles: expect.any(Number),
    })
    expect(Number.isFinite(result.selectionFitness)).toBe(true)
    expect(Number.isFinite(result.inheritedTestFitness)).toBe(true)
    expect(result.inputEncoding).toBe('tracked-egocentric-v5')
    expect(result.scoreProfile).toBe('development')
    expect(result.fitnessNormalizerScore).toBe(10_000)
    expect(result.validationSelection.candidates).toHaveLength(1)
    expect(Number.isFinite(result.validationSelection.rawReturn)).toBe(true)
    expect(Number.isFinite(result.testControls.randomRawReturn)).toBe(true)
    expect(result.ppoLearningBudget?.epochsPerBatch).toBe(4)
    expect(result.learningWork.learnerUpdates).toBeGreaterThan(0)
    expect(result.learningWork.learnerSamples).toBeGreaterThan(0)
    expect(result.learningWork.fullRedevelopments).toBe(1)
    if (algorithm === 'ES-HyperNEAT') {
      expect(result.ppoLearningBudget?.contextSampling).toBe(true)
      expect(result.learningWork.ppoImportanceSamplingEpochs).toBeGreaterThan(0)
      expect(result.learningWork.ppoImportanceMeanESS).toBeGreaterThan(0)
      expect(result.learningWork.ppoImportanceMeanWeight).toBeCloseTo(1)
    }
    expect(result.learningWork.learnedFixedTopologyScore).toBeTypeOf('number')
    expect(result.selectionFixedTopologyRawReturn).toBeTypeOf('number')
    expect(result.redevelopment).toMatchObject({
      disconnected: result.learningWork.redevelopedLinks === 0,
    })
    expect(result.redevelopment?.policyKLSamples).toBeGreaterThan(0)
    expect(Number.isFinite(result.redevelopment?.policyKLMean)).toBe(true)
    expect(Number.isFinite(result.redevelopment?.policyKLMaximum)).toBe(true)
    expect(result.redevelopment?.policyKLMean).toBeGreaterThanOrEqual(0)
    expect(result.redevelopment?.policyKLMaximum).toBeGreaterThanOrEqual(0)
    const generationWork = result.generations[0]?.environmentWork
    expect(generationWork?.fixedTopologyScoringDecisions).toBeGreaterThan(0)
    expect(result.learningWork.fixedTopologyHash).toBeTypeOf('string')
    expect(result.learningWork.redevelopedTopologyHash).toBeTypeOf('string')
    expect(result.learningWork.fixedQueryMapHash).toBeTypeOf('string')
    expect(result.learningWork.redevelopedQueryMapHash).toBeTypeOf('string')
    if (algorithm === 'HyperNEAT') {
      expect(result.learningWork.numericRefreshes).toBeLessThanOrEqual(
        result.learningWork.learnerUpdates
      )
      expect(result.learningWork.generatorVersion).toBe(
        result.learningWork.numericRefreshes
      )
      expect(result.learningWork.materializedVersion).toBe(
        result.learningWork.numericRefreshes
      )
      expect(result.learningWork.expressionFlips).toBe(0)
      expect(result.learningWork.addedNodes).toBe(0)
      expect(result.learningWork.removedNodes).toBe(0)
      expect(result.learningWork.addedLinks).toBe(0)
      expect(result.learningWork.removedLinks).toBe(0)
      expect(result.learningWork.fixedTopologyHash).toBeTypeOf('string')
      expect(result.learningWork.fixedQueryMapHash).toBeTypeOf('string')
      expect(result.learningWork.redevelopedTopologyHash).toBe(
        result.learningWork.fixedTopologyHash
      )
      expect(result.learningWork.redevelopedQueryMapHash).toBe(
        result.learningWork.fixedQueryMapHash
      )
      expect(result.learningWork.onlineAdaptationScore).toBeTypeOf('number')
      expect(result.learningWork.redevelopedFinalScore).toBeTypeOf('number')
    }
    expect(result.firstTargetGeneration).toBeNull()
  }, 30_000)

  test('runs Project 41 PPO with an actor-only ES genome and separate critic', async () => {
    const result = await runAsteroidsOracleCase({
      algorithm: 'ES-HyperNEAT',
      mode: 'ppo-lamarckian',
      criticArchitecture: 'separate-fixed-topology',
      seed: 'asteroids-test:project-41-separated-critic',
      iterations: 0,
      populationSize: 1,
      initialMutations: 0,
      episodes: 1,
      validationEpisodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 8,
      maxNoops: 0,
      threadCount: 1,
      taskCount: 1,
    })

    expect(result.criticArchitecture).toBe('separate-fixed-topology')
    expect(result.status).toBe('completed')
    expect(result.learningWork.learnerUpdates).toBeGreaterThan(0)
    expect(result.learningWork.learnerSamples).toBeGreaterThan(0)
    expect(result.learningWork.fullRedevelopments).toBe(1)
    expect(result.learningWork.fixedTopologyHash).toBeTypeOf('string')
    expect(result.actorRepresentationHealth).toBeDefined()
    expect(result.actorRepresentationHealth?.probeCount).toBeGreaterThan(0)
    expect(result.learningWork.actorCriticOptimization).toBeDefined()
    expect(
      result.learningWork.actorCriticOptimization?.actor.appliedUpdates
    ).toBe(result.learningWork.learnerUpdates)
    expect(
      result.learningWork.actorCriticOptimization?.critic.appliedUpdates
    ).toBe(result.learningWork.learnerUpdates)
    expect(result.selectionPreLearningRawReturn).toBeTypeOf('number')
    expect(result.selectionFixedTopologyRawReturn).toBeTypeOf('number')
    expect(result.inheritedTestRawReturn).toBeTypeOf('number')
  }, 30_000)

  test('runs composite PPO with coevolved actor and critic writeback', async () => {
    const result = await runAsteroidsOracleCase({
      algorithm: 'ES-HyperNEAT',
      mode: 'ppo-lamarckian',
      criticArchitecture: 'coevolved-composite',
      seed: 'asteroids-test:project-42-composite-critic',
      iterations: 1,
      populationSize: 4,
      initialMutations: 20,
      episodes: 1,
      validationEpisodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 8,
      maxNoops: 0,
      threadCount: 1,
      taskCount: 1,
    })

    expect(result.criticArchitecture).toBe('coevolved-composite')
    expect(result.status).toBe('completed')
    expect(result.learningWork.learnerUpdates).toBeGreaterThan(0)
    expect(result.learningWork.learnerSamples).toBeGreaterThan(0)
    expect(result.learningWork.fullRedevelopments).toBe(1)
    expect(result.actorRepresentationHealth).toBeDefined()
    expect(result.learningWork.actorCriticOptimization).toBeDefined()
    expect(result.selectionPreLearningRawReturn).toBeTypeOf('number')
    expect(result.selectionFixedTopologyRawReturn).toBeTypeOf('number')
    expect(result.inheritedTestRawReturn).toBeTypeOf('number')
  }, 30_000)

  test.each([
    'ppo-no-update',
    'ppo-baldwinian',
    'ppo-lamarckian',
  ] as const)('direct NEAT %s exposes paired PPO lifecycle evidence', async (mode) => {
    const result = await runAsteroidsOracleCase({
      algorithm: 'NEAT',
      mode,
      seed: `asteroids-direct-ppo-test:${mode}`,
      iterations: 0,
      populationSize: 1,
      initialMutations: 0,
      episodes: 1,
      validationEpisodes: 1,
      testEpisodes: 1,
      maxEpisodeSteps: 8,
      maxNoops: 0,
      threadCount: 1,
      taskCount: 1,
    })

    expect(result.selectionPreLearningRawReturn).toBeTypeOf('number')
    expect(result.selectionAdaptationRawReturn).toBeTypeOf('number')
    expect(result.ppoLearningBudget?.updatesEnabled).toBe(
      mode !== 'ppo-no-update'
    )
    expect(result.learningWork.ppoUpdatesEnabled).toBe(mode !== 'ppo-no-update')
    const generationWork = result.generations[0]?.environmentWork
    expect(generationWork).toBeDefined()
    expect(generationWork?.preLearningDecisions).toBeGreaterThan(0)
    expect(generationWork?.adaptationDecisions).toBeGreaterThan(0)
    expect(generationWork?.frozenScoringDecisions).toBeGreaterThan(0)
    expect(generationWork?.totalDecisions).toBe(
      (generationWork?.preLearningDecisions ?? 0) +
        (generationWork?.adaptationDecisions ?? 0) +
        (generationWork?.frozenScoringDecisions ?? 0)
    )
    if (mode === 'ppo-no-update') {
      expect(result.selectionRawReturn).toBe(
        result.selectionPreLearningRawReturn
      )
      expect(result.learningWork.learnerUpdates).toBe(0)
      expect(result.learningWork.learnerSamples).toBe(0)
      expect(result.learningWork.ppoLastOptimizerUpdateStep).toBe(0)
    } else {
      expect(result.learningWork.learnerUpdates).toBeGreaterThan(0)
      expect(result.learningWork.learnerSamples).toBeGreaterThan(0)
      expect(result.learningWork.ppoFirstOptimizerUpdateStep).toBe(1)
      expect(result.learningWork.ppoLastOptimizerUpdateStep).toBe(
        result.learningWork.learnerUpdates
      )
      expect(Number.isFinite(result.learningWork.ppoMeanValueLoss)).toBe(true)
    }
  }, 30_000)
})

function emptyAsteroidsRam(): Uint8Array {
  const ram = new Uint8Array(ASTEROIDS_RAM_SIZE)
  for (const index of [3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 17, 18, 19]) {
    ram[index] = 224
  }
  return ram
}

function populatedAsteroidFeatures(observation: Float64Array): number[][] {
  const populated: number[][] = []
  for (
    let offset = ASTEROIDS_SHIP_FEATURE_COUNT;
    offset < ASTEROIDS_PLAYER_MISSILE_FEATURE_OFFSET;
    offset += ASTEROIDS_FEATURES_PER_ASTEROID
  ) {
    if (observation[offset] === 0) continue
    populated.push(
      Array.from(
        observation.slice(offset, offset + ASTEROIDS_FEATURES_PER_ASTEROID)
      )
    )
  }
  return populated
}
