import { Worker } from 'node:worker_threads'

import { NEATAlgorithm } from '@neat-evolution/neat'
import { describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'
import {
  type Champion,
  championExecutor,
  EvolutionSession,
  type EvolutionSessionOptions,
  type Generation,
  SharedWorkers,
} from '../src/index.ts'
import { createEnvironment } from './fixtures/fullRun.ts'

/** Each evaluation asks other questions, so the scores are partly luck. */
const createSession = (
  name: AlgorithmName,
  options: Partial<EvolutionSessionOptions> = {}
) =>
  new EvolutionSession({
    algorithm: algorithms[name],
    environment: createEnvironment(),
    population: { populationSize: 20, heroes: 3 },
    seed: 'heroes',
    ...options,
  })

const createWorker = () =>
  new Worker(new URL('./fixtures/fullRun.worker.ts', import.meta.url))

describe('heroes', () => {
  test.each(Object.keys(algorithms) as AlgorithmName[])(
    'of %s are the same in this thread, in shared workers, and after a restart',
    async (name) => {
      const generations = 6
      const local = createSession(name)
      await local.evolve({ generations })
      expect(local.checkpoint?.heroes).toHaveLength(3)

      const workers = new SharedWorkers({ createWorker, threads: 3 })
      const shared = [
        createSession(name, { workers }),
        createSession(name, { workers }),
      ]
      await Promise.all(
        shared.map((session) => session.evolve({ generations }))
      )
      await workers.close()
      for (const { checkpoint } of shared) {
        expect(checkpoint).toEqual(local.checkpoint)
      }

      let stored: unknown
      for (const part of [1, 2, 3]) {
        const session = createSession(name, { checkpoint: stored })
        expect(session.ignoredCheckpoint).toBeUndefined()
        await session.evolve({ generations: part })
        stored = JSON.parse(JSON.stringify(session.checkpoint))
      }
      expect(stored).toEqual(local.checkpoint)
    },
    60_000
  )

  test('come with their proven score, the best one first', async () => {
    const seen: Generation[] = []
    const session = createSession('NEAT', {
      onGeneration: (generation) => void seen.push(generation),
    })
    await session.evolve({ generations: 30 })

    expect(seen[0]?.heroes).toEqual([])
    const last = seen.at(-1)
    expect(last?.heroes).toEqual(session.checkpoint?.heroes)
    for (const { algorithm, generation, scores } of last?.heroes ?? []) {
      expect(algorithm).toBe(NEATAlgorithm.id)
      expect(generation + scores).toBe(31)
    }
  })

  test('belong to the checkpoint that is checked for damage', async () => {
    const session = createSession('NEAT')
    await session.evolve({ generations: 3 })
    const { checkpoint } = session
    const heroes = checkpoint?.heroes?.map((hero) => ({ ...hero, fitness: 9 }))
    expect(heroes).toHaveLength(3)
    expect(
      createSession('NEAT', { checkpoint: { ...checkpoint, heroes } })
        .ignoredCheckpoint?.reason
    ).toBe('damaged')
  })

  test('are off by default', async () => {
    const session = createSession('NEAT', {
      population: { populationSize: 20 },
      onGeneration: ({ heroes }) => expect(heroes).toEqual([]),
    })
    await session.evolve({ generations: 3 })
    expect(session.checkpoint).not.toHaveProperty('heroes')
  })

  test('come with a score without luck', async () => {
    /** What the network scores on average, so with a luck of 1. */
    const skill = (champion: Champion): number =>
      championExecutor(NEATAlgorithm, champion).forward([1, -0.5])[0] ?? 0
    const errors = { champion: 0, hero: 0 }
    let count = 0
    const session = new EvolutionSession({
      algorithm: NEATAlgorithm,
      environment: {
        description: { inputs: 2, outputs: 1 },
        isAsync: false,
        toFactoryOptions: () => null,
        evaluate: (executor, context) =>
          (executor.forward([1, -0.5])[0] ?? 0) *
          2 *
          (context?.rng?.gen() ?? 0),
      },
      population: { heroes: 10 },
      seed: 'luck',
      onGeneration: ({ champion, heroes: [hero] }) => {
        if (hero == null) return
        errors.champion += champion.fitness - skill(champion)
        errors.hero += hero.fitness - skill(hero)
        count++
      },
    })
    await session.evolve({ generations: 60 })

    expect(count).toBe(59)
    expect(errors.champion / count).toBeGreaterThan(0.8)
    expect(Math.abs(errors.hero / count)).toBeLessThan(0.1)
  })
})
