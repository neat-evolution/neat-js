import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_RAM_SIZE,
  ASTEROIDS_SCENE_INPUT_COUNT,
  AsteroidsEnvironment,
} from '../src/features/asteroids/AsteroidsEnvironment.js'
import {
  ASTEROIDS_FEATURES_PER_ASTEROID,
  ASTEROIDS_SHIP_FEATURE_COUNT,
  AsteroidsRamSceneEncoder,
  createAsteroidsSceneInputPoints,
} from '../src/features/asteroids/AsteroidsRamScene.js'
import { runAsteroidsOracleCase } from '../src/features/asteroids/asteroidsOracle.js'
import { loadALEModule } from '../src/features/asteroids/loadALE.js'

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

  test('advertises one compact geometric scene observation', () => {
    expect(new AsteroidsEnvironment().description).toEqual({
      inputs: ASTEROIDS_SCENE_INPUT_COUNT,
      outputs: ASTEROIDS_ACTION_COUNT,
    })
    const points = createAsteroidsSceneInputPoints()
    expect(points).toHaveLength(ASTEROIDS_SCENE_INPUT_COUNT)
    expect(new Set(points.map((point) => point.join(','))).size).toBe(
      ASTEROIDS_SCENE_INPUT_COUNT
    )
  })

  test('encodes toroidal asteroid geometry and temporal relative velocity', () => {
    const encoder = new AsteroidsRamSceneEncoder()
    const first = emptyAsteroidsRam()
    first[60] = 0
    first[73] = 250
    first[74] = 100
    first[3] = 100
    first[21] = 5

    const firstObservation = encoder.encode(first)
    expect(firstObservation).toHaveLength(ASTEROIDS_SCENE_INPUT_COUNT)
    expect(encoder.activeAsteroidCount).toBe(1)
    expect(firstObservation[0]).toBe(0)
    expect(firstObservation[1]).toBe(0)
    const populated = populatedAsteroidFeatures(firstObservation)
    expect(populated).toHaveLength(1)
    expect(populated[0]?.[0]).toBeGreaterThan(0.9)

    const second = Uint8Array.from(first)
    second[21] = 7
    const secondObservation = encoder.encode(second)
    const moved = populatedAsteroidFeatures(secondObservation)
    expect(moved[0]?.[2]).toBeGreaterThan(0)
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
    })

    expect(result.status).toBe('completed')
    expect(Number.isFinite(result.selectionFitness)).toBe(true)
    expect(Number.isFinite(result.inheritedTestFitness)).toBe(true)
    expect(result.inputEncoding).toBe('ram-egocentric-v1')
    expect(result.ppoLearningBudget?.epochsPerBatch).toBe(4)
    expect(result.learningWork.learnerUpdates).toBeGreaterThan(0)
    expect(result.learningWork.learnerSamples).toBeGreaterThan(0)
    expect(result.learningWork.fullRedevelopments).toBe(1)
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
    offset < observation.length;
    offset += ASTEROIDS_FEATURES_PER_ASTEROID
  ) {
    if (observation[offset] === 0) continue
    populated.push(Array.from(observation.slice(offset, offset + 4)))
  }
  return populated
}
