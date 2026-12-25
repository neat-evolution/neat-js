import { algorithms } from '@neat-evolution/evolution-session/algorithms'
import type { StaticExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vite-plus/test'

import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from '../src/features/cartpole/CartPoleEnvironment.ts'
import { runIndependentExperiment } from '../src/features/harness/runIndependentExperiment.ts'

const environmentOptions: CartPoleFactoryOptions = {
  episodes: 1,
  maxEpisodeSteps: 8,
}
const session = {
  algorithm: algorithms.NEAT,
  environment: new CartPoleEnvironment(environmentOptions),
  population: { populationSize: 4 },
  seed: 'experiment',
}

describe('runIndependentExperiment', () => {
  test('counts the first population as generation zero', async () => {
    const result = await runIndependentExperiment({
      session,
      maxGenerations: 3,
      targetFitness: 0,
      evaluateChampion: (executor) => executor.forward([0, 0, 0, 0]).length,
    })

    expect(result.summary).toMatchObject({
      firstTargetGeneration: 0,
      evaluatedGenerations: 1,
      evolvedGenerations: 0,
      stopReason: 'target-reached',
    })
    expect(result.championGeneration).toBe(result.generations[0])
    expect(result.heldOut).toBe(2)
  })

  test('records every generation when the target is out of reach', async () => {
    const result = await runIndependentExperiment({
      session,
      maxGenerations: 2,
      targetFitness: Infinity,
      createGeneration: (generation, population) => ({
        ...generation,
        species: population.species.size,
      }),
      evaluateChampion: () => null,
    })

    expect(result.generations.map(({ generation }) => generation)).toEqual([
      0, 1, 2,
    ])
    for (const { species } of result.generations) {
      expect(species).toBeGreaterThan(0)
    }
    expect(result.summary).toMatchObject({
      firstTargetGeneration: null,
      timeToTargetMs: null,
      evolvedGenerations: 2,
      stopReason: 'max-generations',
    })
    expect(result.summary.selectionFitness).toBe(
      Math.max(
        ...result.generations.map(({ selectionFitness }) => selectionFitness)
      )
    )
  })

  test('goes on until a second check confirms a champion, and tests that one', async () => {
    const checked: unknown[] = []
    const result = await runIndependentExperiment({
      session,
      maxGenerations: 5,
      targetFitness: 0,
      confirmTarget: (executor) => checked.push(executor) === 3,
      evaluateChampion: (executor) => executor.forward([0.1, 0.2, 0, 0])[0],
    })

    expect(checked).toHaveLength(3)
    expect(
      result.generations.map(({ targetReached }) => targetReached)
    ).toEqual([false, false, true])
    expect(result.summary.firstTargetGeneration).toBe(2)
    expect(result.championGeneration).toBe(result.generations[2])
    expect(result.heldOut).toBe(
      (checked[2] as StaticExecutor).forward([0.1, 0.2, 0, 0])[0]
    )
  })

  test('does not ask for a check below the target', async () => {
    const result = await runIndependentExperiment({
      session,
      maxGenerations: 1,
      targetFitness: Infinity,
      confirmTarget: () => {
        throw new Error('not reached')
      },
      evaluateChampion: () => null,
    })
    expect(result.summary.stopReason).toBe('max-generations')
  })

  test('can ask for evolution before the target counts', async () => {
    const result = await runIndependentExperiment({
      session,
      maxGenerations: 3,
      targetFitness: 0,
      minimumTargetGeneration: 1,
      evaluateChampion: () => null,
    })

    expect(
      result.generations.map(({ targetReached }) => targetReached)
    ).toEqual([false, true])
    expect(result.summary.firstTargetGeneration).toBe(1)
  })
})
