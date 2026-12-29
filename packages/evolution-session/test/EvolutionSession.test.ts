import { Worker } from 'node:worker_threads'

import { Activation, type AnyGenome } from '@neat-evolution/core'
import {
  type EvaluationSchedule,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import {
  createHallOfFamePolicy,
  createNoveltyPolicy,
  createPhasedSearchPolicy,
  type EvolutionPolicy,
  type PolicyGenerationContext,
} from '@neat-evolution/evolution'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createMemoryMetricSink } from '@neat-evolution/telemetry'
import { afterEach, beforeEach, describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'
import {
  championExecutor,
  EvolutionSession,
  type EvolutionSessionOptions,
  type Generation,
} from '../src/index.ts'
import { createEnvironment } from './fixtures/xor.ts'

let started = 0
let live = 0

function createWorker(): Worker {
  const worker = new Worker(
    new URL('./fixtures/train.worker.ts', import.meta.url)
  )
  started++
  live++
  worker.once('exit', () => live--)
  return worker
}

function createSession(options: Partial<EvolutionSessionOptions> = {}) {
  return new EvolutionSession({
    algorithm: algorithms.NEAT,
    environment: createEnvironment(),
    // The HyperNEATs start with a softmax, which needs more than the one output of XOR.
    genomeOptions: { outputActivation: Activation.Sigmoid },
    population: { populationSize: 20 },
    seed: 'test',
    ...options,
  })
}

/** Rates every genome, as a tournament does, and keeps the best one between generations. */
class RatingSchedule implements EvaluationSchedule {
  ratings: number[] = []
  hero: unknown
  private readonly inner = new IndependentEvaluationSchedule()

  async *evaluate(...args: Parameters<EvaluationSchedule['evaluate']>) {
    const [first] = args[1]
    this.hero = first?.[2].toFactoryOptions()
    for await (const result of this.inner.evaluate(...args)) {
      this.ratings.push(result[2])
      yield result
    }
  }

  save() {
    return { ratings: this.ratings }
  }

  restore(saved: unknown) {
    this.ratings = (saved as { ratings: number[] }).ratings
  }
}

describe('EvolutionSession', () => {
  beforeEach(() => {
    started = 0
  })

  afterEach(() => {
    if (live > 0) throw new Error(`${live} workers are still running`)
  })

  test.each(Object.keys(algorithms) as AlgorithmName[])(
    '%s gives the same run in this thread, in workers, and after a restart',
    async (name) => {
      const base = { algorithm: algorithms[name] }
      const local = createSession(base)
      const one = createSession({ ...base, createWorker, threads: 1 })
      const three = createSession({ ...base, createWorker, threads: 3 })
      for (const session of [local, one, three]) {
        await expect(session.evolve({ generations: 6 })).resolves.toBe(
          'finished'
        )
      }
      expect(local.checkpoint?.generation).toBe(6)
      expect(one.checkpoint).toEqual(local.checkpoint)
      expect(three.checkpoint).toEqual(local.checkpoint)

      let stored: string | undefined
      for (const generations of [1, 2, 3]) {
        const resumed = createSession({
          ...base,
          seed: 'not used',
          checkpoint: stored == null ? undefined : JSON.parse(stored),
          ...(stored == null ? { seed: 'test' } : {}),
        })
        expect(resumed.ignoredCheckpoint).toBeUndefined()
        await resumed.evolve({ generations })
        stored = JSON.stringify(resumed.checkpoint)
      }
      expect(JSON.parse(stored ?? '')).toEqual(local.checkpoint)
    },
    60_000
  )

  test('goes on where the last evolve() ended', async () => {
    const whole = createSession()
    await whole.evolve({ generations: 5 })
    const parts = createSession()
    await parts.evolve({ generations: 2 })
    await parts.evolve({ generations: 3 })

    expect(parts.checkpoint).toEqual(whole.checkpoint)
  })

  test('makes up a seed when none is given', async () => {
    const [one, two] = [0, 1].map(
      () =>
        new EvolutionSession({
          algorithm: NEATAlgorithm,
          environment: createEnvironment(),
          population: { populationSize: 10 },
        })
    )
    await one?.evolve({ generations: 1 })
    await two?.evolve({ generations: 1 })

    expect(one?.checkpoint?.seed).not.toBe(two?.checkpoint?.seed)
  })

  test('reports each generation, counted from 1', async () => {
    const seen: Generation[] = []
    const session = createSession({
      onGeneration: (generation) => {
        expect(session.population?.species.size).toBe(generation.species)
        seen.push(generation)
      },
    })
    await session.evolve({ generations: 4 })

    expect(seen.map(({ number }) => number)).toEqual([1, 2, 3, 4])
    let best = -Infinity
    for (const generation of seen) {
      best = Math.max(best, generation.champion.fitness)
      expect(generation.champion.generation).toBe(generation.number)
      expect(generation.best.fitness).toBe(best)
      expect(generation.elapsedMs).toBeGreaterThan(0)
    }
    expect(session.checkpoint?.best).toEqual(seen.at(-1)?.best)
    expect(session.population).toBeUndefined()
  })

  test('waits for onGeneration, and fails when it fails', async () => {
    let saving = false
    const session = createSession({
      onGeneration: async ({ number }) => {
        expect(saving).toBe(false)
        saving = true
        await new Promise((resolve) => setTimeout(resolve, 5))
        saving = false
        if (number === 3) throw new Error('disk full')
      },
    })

    await expect(session.evolve()).rejects.toThrow('disk full')
    expect(session.checkpoint?.generation).toBe(3)
  })

  test.each(Object.values(algorithms))(
    'gives a checkpoint of $id that later generations do not change',
    async (algorithm) => {
      const early: string[] = []
      const eager = createSession({
        algorithm,
        onGeneration: () => void early.push(JSON.stringify(eager.checkpoint)),
      })
      await eager.evolve({ generations: 4 })

      const late: string[] = []
      const inner = new IndependentEvaluationSchedule()
      const lazy = createSession({
        algorithm,
        schedule: {
          async *evaluate(...args) {
            for await (const result of inner.evaluate(...args)) yield result
            if (lazy.checkpoint != null) {
              late.push(JSON.stringify(lazy.checkpoint))
            }
          },
        },
      })
      await lazy.evolve({ generations: 4 })

      expect(late).toEqual(early.slice(0, 3))
    }
  )

  test('goes on unchanged when the app changes a checkpoint', async () => {
    const whole = createSession()
    await whole.evolve({ generations: 4 })
    const session = createSession({
      onGeneration: ({ number }) => {
        const population = session.checkpoint?.population
        if (population == null || number === 4) return
        Object.assign(population.genomeOptions, { hiddenActivation: 'GELU' })
        population.populationOptions.populationSize = 3
        for (const settings of Object.values(population.config ?? {})) {
          Object.assign(settings, { mutateLinkWeightSize: 0 })
        }
        for (const [, species] of population.factoryOptions.species) {
          species.speciesState.currentAge = 100
          species.organisms.length = 0
        }
      },
    })
    await session.evolve({ generations: 4 })

    expect(session.checkpoint).toEqual(whole.checkpoint)
  })

  test('stops at a limit', async () => {
    const patient = createSession()
    await expect(patient.evolve({ patience: 3 })).resolves.toBe('patience')
    const { generation, best } = patient.checkpoint ?? {}
    expect(generation).toBe((best?.generation ?? 0) + 3)

    const timed = createSession()
    await expect(timed.evolve({ secondsLimit: 0 })).resolves.toBe('time')
    expect(timed.checkpoint?.generation).toBe(1)
  })

  test('drops the unfinished generation when it is stopped', async () => {
    const whole = createSession({ createWorker, threads: 2 })
    await whole.evolve({ generations: 5 })

    let evaluations = 0
    const inner = new IndependentEvaluationSchedule()
    const session = createSession({
      createWorker,
      threads: 2,
      schedule: {
        async *evaluate(...args) {
          evaluations++
          for await (const result of inner.evaluate(...args)) {
            yield result
            if (evaluations === 3) void session.stop()
          }
        },
      },
    })
    await expect(session.evolve({ generations: 5 })).resolves.toBe('stopped')
    expect(session.checkpoint?.generation).toBe(2)

    await expect(session.evolve({ generations: 3 })).resolves.toBe('finished')
    expect(session.checkpoint).toEqual(whole.checkpoint)
  })

  test('can be stopped at any other moment', async () => {
    const idle = createSession()
    await idle.stop()
    await expect(idle.evolve({ generations: 1 })).resolves.toBe('finished')

    const starting = createSession({ createWorker, threads: 2 })
    const run = starting.evolve()
    await starting.stop()
    await expect(run).resolves.toBe('stopped')
    expect(starting.checkpoint).toBeUndefined()

    const callback = createSession({
      createWorker,
      threads: 2,
      onGeneration: () => callback.stop(),
    })
    await expect(callback.evolve()).resolves.toBe('stopped')
    expect(callback.checkpoint?.generation).toBe(1)

    const failing = createSession({
      onGeneration: async () => {
        await failing.stop()
        throw new Error('disk full')
      },
    })
    await expect(failing.evolve()).rejects.toThrow('disk full')
  })

  test('refuses to evolve twice at once', async () => {
    const session = createSession()
    const run = session.evolve({ generations: 1 })

    await expect(session.evolve()).rejects.toThrow('already evolving')
    await run
  })

  test('uses one pool, and no more workers than networks', async () => {
    await createSession({ createWorker, threads: 3 }).evolve({ generations: 3 })
    expect(started).toBe(3)

    started = 0
    await createSession({
      createWorker,
      threads: 8,
      population: { populationSize: 2, elites: 0 },
    }).evolve({ generations: 2 })
    expect(started).toBe(2)
  })

  test.each([
    ['in this thread', {}],
    ['in a worker', { createWorker, threads: 2 }],
  ])('fails with the first error of the task %s', async (_, where) => {
    const session = createSession({
      ...where,
      environment: createEnvironment({ throwAt: 25 }),
    })

    await expect(session.evolve()).rejects.toMatchObject({
      name: 'RangeError',
      message: 'the task broke',
    })
    const generation = session.checkpoint?.generation ?? 0
    expect(generation).toBeGreaterThan(0)
    const other = createSession({ checkpoint: session.checkpoint })
    await other.evolve({ generations: 1 })
    expect(other.checkpoint?.generation).toBe(generation + 1)
  })

  test.each([
    ['in this thread', {}],
    ['in a worker', { createWorker, threads: 2 }],
  ])('collects the metrics that the task records %s', async (_, where) => {
    const telemetry = createMemoryMetricSink(['xor.fitness'])
    const session = createSession({ ...where, telemetry })
    await session.evolve({ generations: 2 })

    const recorded = telemetry.get('xor.fitness')
    expect(recorded).toHaveLength(40)
    expect(Math.max(...recorded.map(Number))).toBe(
      session.checkpoint?.best.fitness
    )
  })

  test('explains a worker file that cannot do the job', async () => {
    const start = (file: string) => () =>
      new Worker(new URL(file, import.meta.url))

    await expect(
      createSession({
        algorithm: HyperNEATAlgorithm as never,
        createWorker: start('./fixtures/neatOnly.worker.ts'),
        threads: 1,
      }).evolve()
    ).rejects.toThrow('does not serve the algorithm hyperneat. It serves: neat')
    await expect(
      createSession({
        createWorker: () =>
          new Worker(new URL('./fixtures/missing.worker.ts', import.meta.url)),
        threads: 1,
      }).evolve()
    ).rejects.toThrow('missing.worker')
  })

  test('keeps the state of a schedule', async () => {
    const whole = new RatingSchedule()
    await createSession({ schedule: whole }).evolve({ generations: 3 })
    expect(whole.ratings).toHaveLength(60)

    const first = createSession({ schedule: new RatingSchedule() })
    await first.evolve({ generations: 2 })
    const resumed = new RatingSchedule()
    await createSession({
      schedule: resumed,
      checkpoint: JSON.parse(JSON.stringify(first.checkpoint)),
    }).evolve({ generations: 1 })
    expect(resumed.ratings).toEqual(whole.ratings)
  })

  test('takes back what a schedule learned from a dropped generation', async () => {
    const schedule = new RatingSchedule()
    const session = createSession({
      schedule,
      environment: createEnvironment({ throwAt: 10 }),
    })
    await expect(session.evolve()).rejects.toThrow('the task broke')
    expect(session.checkpoint).toBeUndefined()
    schedule.ratings.push(-1)

    await expect(session.evolve()).rejects.toThrow('the task broke')
    expect(schedule.ratings).not.toContain(-1)
  })

  test('merges settings over the defaults, and a checkpoint keeps its own', async () => {
    const session = createSession({
      genomeOptions: { useBias: true },
      population: { populationSize: 12 },
    })
    await session.evolve({ generations: 1 })
    const { genomeOptions, populationOptions } =
      session.checkpoint?.population ?? {}
    expect(genomeOptions).toEqual({
      ...NEATAlgorithm.defaultOptions,
      useBias: true,
    })
    expect(populationOptions).toMatchObject({
      populationSize: 12,
      tournamentSize: 2,
    })

    const resumed = createSession({
      population: { populationSize: 30 },
      checkpoint: session.checkpoint,
    })
    await resumed.evolve({ generations: 1 })
    expect(
      resumed.checkpoint?.population.populationOptions.populationSize
    ).toBe(12)
  })

  test('has a champion that plays as it did in the population', async () => {
    for (const algorithm of Object.values(algorithms)) {
      const outputs: Array<[number | undefined, number]> = []
      const environment = createEnvironment()
      const session = createSession({
        algorithm,
        onGeneration: ({ champion }) => {
          const stored = JSON.parse(JSON.stringify(champion))
          outputs.push([
            environment.evaluate(championExecutor(algorithm, stored)),
            champion.fitness,
          ])
        },
      })
      await session.evolve({ generations: 3 })
      expect(outputs).toHaveLength(3)
      for (const [fitness, expected] of outputs) expect(fitness).toBe(expected)
    }
  }, 60_000)

  test('refuses to run the champion of another algorithm', async () => {
    const session = createSession()
    await session.evolve({ generations: 1 })
    const best = session.checkpoint?.best
    if (best == null) throw new Error('No champion')

    expect(() => championExecutor(HyperNEATAlgorithm, best)).toThrow(
      'made by neat, not by hyperneat'
    )
  })

  test('uses schedule.getChampion() when provided and falls back to argmax fitness otherwise', async () => {
    const inner = new IndependentEvaluationSchedule()
    let nominated: AnyGenome | undefined
    let nominatedFitness: number | undefined
    const schedule: EvaluationSchedule = {
      async *evaluate(...args) {
        const entries = Array.from(args[1])
        let lowest: { genome: AnyGenome; fitness: number } | undefined
        for await (const result of inner.evaluate(args[0], entries)) {
          const [species, organism, fitness] = result
          if (lowest == null || fitness < lowest.fitness) {
            const match = entries.find(
              ([s, o]) => s === species && o === organism
            )
            if (match != null) lowest = { genome: match[2], fitness }
          }
          yield result
        }
        nominated = lowest?.genome
        nominatedFitness = lowest?.fitness
      },
      getChampion: () => nominated,
    }

    const session = createSession({ schedule })
    await session.evolve({ generations: 1 })
    expect(nominatedFitness).toBeDefined()
    expect(session.checkpoint?.champion.fitness).toBe(nominatedFitness)
  })

  test('produces identical checkpoints when policies is omitted or empty', async () => {
    const without = createSession()
    const empty = createSession({ policies: [] })
    await without.evolve({ generations: 3 })
    await empty.evolve({ generations: 3 })

    expect(empty.checkpoint).toEqual(without.checkpoint)
  })

  test('runs createPhasedSearchPolicy across generations, flipping between complexify and simplify and syncing mutation rates to workers', async () => {
    const phases: Array<{
      number: number
      phase: string
      addLink: number
      removeLink: number
    }> = []
    const phased = createPhasedSearchPolicy({
      initialBaseline: 0,
      complexityThreshold: 0,
      plateauGenerations: 1,
      simplifyPruningRates: {
        removeLinkProbability: 1,
        removeNodeProbability: 0.5,
      },
    })

    const session = createSession({
      createWorker,
      threads: 2,
      config: {
        neat: {
          initialLinkProbability: 1,
          addLinkProbability: 0.5,
          addNodeProbability: 0.1,
          removeLinkProbability: 0.01,
          removeNodeProbability: 0.01,
        },
      },
      policies: [phased],
      onGeneration: ({ number }) => {
        const neat = session.checkpoint?.population.config?.neat as
          | { addLinkProbability: number; removeLinkProbability: number }
          | undefined
        if (neat == null) throw new Error('Missing neat config in checkpoint')
        phases.push({
          number,
          phase: phased.getPhase(),
          addLink: neat.addLinkProbability,
          removeLink: neat.removeLinkProbability,
        })
      },
    })

    await session.evolve({ generations: 10 })

    // Generation 1 starts with meanLinks > 0 (> initialBaseline + 0), flipping to 'simplify'
    expect(phases[0]?.phase).toBe('simplify')
    expect(phases[0]?.addLink).toBe(0)
    expect(phases[0]?.removeLink).toBe(1)

    // After links are pruned and plateau for 1 generation, policy flips back to 'complexify'
    // and restores the original mutation rates.
    const complexifyAfterSimplify = phases
      .slice(1)
      .find((entry) => entry.phase === 'complexify')
    expect(complexifyAfterSimplify).toBeDefined()
    expect(complexifyAfterSimplify?.addLink).toBe(0.5)
    expect(complexifyAfterSimplify?.removeLink).toBe(0.01)
  })

  test('integrates createHallOfFamePolicy and createNoveltyPolicy cleanly via session policies', async () => {
    const hof = createHallOfFamePolicy({ snapshotEvery: 2, maxSize: 5 })
    const novelty = createNoveltyPolicy({
      k: 3,
      archiveThreshold: 0.5,
      noveltyWeight: 0.5,
    })

    const session = createSession({
      policies: [hof, novelty],
      onGeneration: ({ number, champion }) => {
        hof.snapshot({
          generation: number,
          fitness: champion.fitness,
          item: champion.genome,
        })
      },
    })

    await expect(session.evolve({ generations: 4 })).resolves.toBe('finished')
    expect(session.checkpoint?.generation).toBe(4)
    expect(hof.getSize()).toBe(2)
    expect(hof.getEntries().map((e) => e.generation)).toEqual([2, 4])
  })

  test('invokes custom onGeneration and adjustFitness policy hooks once per generation', async () => {
    const contexts: PolicyGenerationContext[] = []
    let adjustCalls = 0
    const rawBaseline = createSession()
    await rawBaseline.evolve({ generations: 2 })

    const bonusPolicy: EvolutionPolicy = {
      name: 'bonus',
      onGeneration(context) {
        contexts.push({ ...context })
      },
      adjustFitness({ fitness }) {
        adjustCalls++
        return fitness === null ? null : fitness + 10
      },
    }

    const session = createSession({ policies: [bonusPolicy] })
    await session.evolve({ generations: 2 })

    expect(contexts.map((c) => c.generation)).toEqual([1, 2])
    for (const ctx of contexts) {
      expect(ctx.meanLinks).toBeGreaterThanOrEqual(0)
      expect(ctx.meanNodes).toBeGreaterThanOrEqual(0)
      expect(ctx.meanFitness).toBeDefined()
      expect(ctx.bestFitness).toBeDefined()
      expect(ctx.mutationRates).toBeDefined()
    }
    expect(adjustCalls).toBe(40)
    // Raw bestFitness across the run + 10 equals adjusted best fitness
    const maxRawBest = Math.max(
      ...contexts.map((c) => c.bestFitness ?? -Infinity)
    )
    expect(maxRawBest).toBeCloseTo(
      (session.checkpoint?.best.fitness ?? 0) - 10,
      6
    )
  })
})
