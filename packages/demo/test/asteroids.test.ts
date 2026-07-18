import { describe, expect, test } from 'vitest'
import {
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_RAM_INPUT_COUNT,
  ASTEROIDS_SCREEN_INPUT_COUNT,
  AsteroidsEnvironment,
  createAsteroidsScreenInputPoints,
} from '../src/features/asteroids/AsteroidsEnvironment.js'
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
    expect(ale.getRAM()).toHaveLength(ASTEROIDS_RAM_INPUT_COUNT)
    ;(ale as typeof ale & { delete?: () => void }).delete?.()
  })

  test('advertises compact RAM and geometric screen observation profiles', () => {
    expect(
      new AsteroidsEnvironment({ observation: 'ram' }).description
    ).toEqual({
      inputs: ASTEROIDS_RAM_INPUT_COUNT,
      outputs: ASTEROIDS_ACTION_COUNT,
    })
    expect(
      new AsteroidsEnvironment({ observation: 'screen' }).description
    ).toEqual({
      inputs: ASTEROIDS_SCREEN_INPUT_COUNT,
      outputs: ASTEROIDS_ACTION_COUNT,
    })
    const points = createAsteroidsScreenInputPoints()
    expect(points).toHaveLength(ASTEROIDS_SCREEN_INPUT_COUNT)
    expect(new Set(points.map((point) => point.join(','))).size).toBe(
      ASTEROIDS_SCREEN_INPUT_COUNT
    )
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
      observation: 'screen',
      threadCount: 1,
      taskCount: 1,
    })

    expect(result.status).toBe('completed')
    expect(Number.isFinite(result.selectionFitness)).toBe(true)
    expect(Number.isFinite(result.inheritedTestFitness)).toBe(true)
  }, 30_000)
})
