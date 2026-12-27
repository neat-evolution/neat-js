import { Worker } from 'node:worker_threads'

import { Activation } from '@neat-evolution/core'
import {
  AntitheticES,
  fromState,
  SNES,
  type SNESState,
} from '@neat-evolution/evolution-optimizer'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { afterEach, describe, expect, test } from 'vite-plus/test'

import {
  type Champion,
  createMirrorPairSchedule,
  evaluateOptimizerStep,
  EvolutionSession,
  extractChampionWeights,
  OptimizerSession,
  SharedWorkers,
} from '../src/index.ts'
import { createEnvironment } from './fixtures/logic.ts'

let workers: SharedWorkers | undefined

function share(threads: number): SharedWorkers {
  workers = new SharedWorkers({
    createWorker: () =>
      new Worker(new URL('./fixtures/logic.worker.ts', import.meta.url)),
    threads,
  })
  return workers
}

afterEach(async () => {
  await workers?.close()
  workers = undefined
})

async function makeSeedChampion(): Promise<Champion> {
  const session = new EvolutionSession({
    algorithm: NEATAlgorithm,
    environment: createEnvironment({ goal: 'odd' }),
    genomeOptions: { outputActivation: Activation.Sigmoid },
    population: { populationSize: 12 },
    seed: 'opt-base-champion',
  })
  await session.evolve({ generations: 2 })
  const champion = session.checkpoint?.best
  if (champion == null) throw new Error('Expected seed champion')
  return champion
}

describe('extractChampionWeights', () => {
  test('extracts deterministic link keys and weights', async () => {
    const champion = await makeSeedChampion()
    const first = extractChampionWeights(NEATAlgorithm, champion)
    const second = extractChampionWeights(NEATAlgorithm, champion)

    expect(first.linkKeys).toEqual(second.linkKeys)
    expect(Array.from(first.weights)).toEqual(Array.from(second.weights))
    expect(first.linkKeys.length).toBeGreaterThan(0)
    // Sorted ascending
    const sorted = [...first.linkKeys].sort((a, b) => a - b)
    expect(first.linkKeys).toEqual(sorted)
  })

  test('rejects champion from a different algorithm', async () => {
    const champion = await makeSeedChampion()
    expect(() =>
      extractChampionWeights(NEATAlgorithm, {
        ...champion,
        algorithm: 'other',
      })
    ).toThrow('made by other')
  })
})

describe('createMirrorPairSchedule', () => {
  test('keeps mirror pairs together with identical pair seeds in independent mode', async () => {
    const schedule = createMirrorPairSchedule('independent')
    const calls: Array<{ indices: number[]; seed: string | undefined }> = []
    const { createRNG } = await import('@neat-evolution/utils')
    const rng = createRNG('mirror-test')

    const entries = [0, 1, 2, 3, 4].map(
      (i) => [0, i, {} as never] as [number, number, never]
    )

    const out = []
    for await (const item of schedule.evaluate(
      {
        parallelism: 2,
        rng,
        evaluateIndependent: async () => {
          throw new Error('unused')
        },
        evaluateIndependentBatch: async (batch, seeds) => {
          calls.push({
            indices: batch.map((e) => e[1]),
            seed: typeof seeds === 'string' ? seeds : undefined,
          })
          return batch.map(([speciesIndex, organismIndex]) => ({
            speciesIndex,
            organismIndex,
            fitness: organismIndex + 1,
          }))
        },
        evaluateGroup: async () => {
          throw new Error('unused')
        },
      },
      entries
    )) {
      out.push(item)
    }

    expect(calls.map((c) => c.indices)).toEqual([[0, 1], [2, 3], [4]])
    expect(new Set(calls.map((c) => c.seed)).size).toBe(3)
    expect(out).toEqual([
      [0, 0, 1],
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 4],
      [0, 4, 5],
    ])
  })

  test('dispatches mirror pairs via evaluateGroup in group mode', async () => {
    const schedule = createMirrorPairSchedule('group')
    const calls: Array<{ indices: number[]; seed: string | undefined }> = []
    const { createRNG } = await import('@neat-evolution/utils')
    const rng = createRNG('mirror-group-test')

    const entries = [0, 1, 2, 3].map(
      (i) => [0, i, {} as never] as [number, number, never]
    )

    const out = []
    for await (const item of schedule.evaluate(
      {
        parallelism: 2,
        rng,
        evaluateIndependent: async () => {
          throw new Error('unused')
        },
        evaluateIndependentBatch: async () => {
          throw new Error('unused')
        },
        evaluateGroup: async (batch, seed) => {
          calls.push({ indices: batch.map((e) => e[1]), seed })
          return batch.map(([speciesIndex, organismIndex]) => ({
            speciesIndex,
            organismIndex,
            fitness: organismIndex * 2,
          }))
        },
      },
      entries
    )) {
      out.push(item)
    }

    expect(calls.map((c) => c.indices)).toEqual([
      [0, 1],
      [2, 3],
    ])
    expect(out).toEqual([
      [0, 0, 0],
      [0, 1, 2],
      [0, 2, 4],
      [0, 3, 6],
    ])
  })
})

describe('OptimizerSession', () => {
  test('fans candidates across SharedWorkers and preserves SNES sigma across restart', async () => {
    const champion = await makeSeedChampion()
    const { weights } = extractChampionWeights(NEATAlgorithm, champion)
    const shared = share(2)

    const optimizer = new SNES({ dim: weights.length, initialMean: weights })
    const initialSigma = Array.from(optimizer.sigma)

    const session = new OptimizerSession({
      algorithm: NEATAlgorithm,
      environment: createEnvironment({ goal: 'odd' }),
      champion,
      optimizer,
      workers: shared,
      seed: 'snes-session-seed',
    })

    const result = await session.run({ steps: 2, batchSize: 8 })
    await session.close()

    expect(result.step).toBe(2)
    expect(result.fitnesses).toHaveLength(8)
    expect(Number.isFinite(result.bestFitness)).toBe(true)
    expect(result.champion.generation).toBe(champion.generation + 2)
    expect(result.optimizerState.type).toBe('snes')

    const snesState = JSON.parse(
      JSON.stringify(result.optimizerState)
    ) as SNESState
    expect(snesState.sigma).not.toEqual(initialSigma)

    // Resume from serialized state in a new OptimizerSession on the same SharedWorkers
    const resumedOptimizer = fromState(snesState)
    const resumed = new OptimizerSession({
      algorithm: NEATAlgorithm,
      environment: createEnvironment({ goal: 'odd' }),
      champion: result.champion,
      optimizer: resumedOptimizer,
      workers: shared,
      seed: 'snes-session-seed',
    })
    const nextResult = await resumed.step(8)
    await resumed.close()

    expect(nextResult.step).toBe(3)
    expect(nextResult.optimizerState.type).toBe('snes')
    expect((nextResult.optimizerState as SNESState).sigma).toHaveLength(
      weights.length
    )
  }, 60_000)

  test('is deterministic between inline mode and multi-worker mode', async () => {
    const champion = await makeSeedChampion()
    const { weights } = extractChampionWeights(NEATAlgorithm, champion)
    const shared = share(2)

    const inlineResult = await evaluateOptimizerStep({
      algorithm: NEATAlgorithm,
      environment: createEnvironment({ goal: 'odd' }),
      champion,
      optimizer: new AntitheticES({
        dim: weights.length,
        initialMean: weights,
      }),
      batchSize: 6,
      seed: 'det-opt-seed',
    })

    const workerResult = await evaluateOptimizerStep({
      algorithm: NEATAlgorithm,
      environment: createEnvironment({ goal: 'odd' }),
      champion,
      optimizer: new AntitheticES({
        dim: weights.length,
        initialMean: weights,
      }),
      workers: shared,
      batchSize: 6,
      seed: 'det-opt-seed',
    })

    expect(workerResult.fitnesses).toEqual(inlineResult.fitnesses)
    expect(workerResult.bestFitness).toBe(inlineResult.bestFitness)
    expect(workerResult.optimizerState).toEqual(inlineResult.optimizerState)
  }, 60_000)

  test('validates optimizer dimension against champion links', async () => {
    const champion = await makeSeedChampion()
    const optimizer = new SNES({ dim: 999 })

    expect(
      () =>
        new OptimizerSession({
          algorithm: NEATAlgorithm,
          environment: createEnvironment({ goal: 'odd' }),
          champion,
          optimizer,
        })
    ).toThrow('does not match champion link count')
  })

  test('rejects passing both workers and createWorker', async () => {
    const champion = await makeSeedChampion()
    const { weights } = extractChampionWeights(NEATAlgorithm, champion)
    expect(
      () =>
        new OptimizerSession({
          algorithm: NEATAlgorithm,
          environment: createEnvironment({ goal: 'odd' }),
          champion,
          optimizer: new SNES({ dim: weights.length }),
          workers: share(1),
          createWorker: () => {
            throw new Error('unused')
          },
        })
    ).toThrow('either `workers` or `createWorker`')
  })
})
