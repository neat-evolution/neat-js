import { Worker } from 'node:worker_threads'

import { Activation, toFitnessData } from '@neat-evolution/core'
import {
  type EvaluationSchedule,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import type { Evaluator } from '@neat-evolution/evaluator'
import {
  defaultPopulationOptions,
  type Population,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { WorkerEvaluator } from '@neat-evolution/worker-evaluator'
import {
  type AppWorker,
  createInlineWorker,
  Dispatcher,
  WorkerPool,
} from '@neat-evolution/worker-runtime'
import { describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'
import { registerWorker, startWorker } from '../src/startWorker.ts'
import { createEnvironment } from './fixtures/xor.ts'

const groupSchedule: EvaluationSchedule = {
  async *evaluate(context, genomeEntries) {
    const results = await context.evaluateGroup(Array.from(genomeEntries))
    for (const result of results) yield toFitnessData(result)
  },
}

const independentBatchSchedule: EvaluationSchedule = {
  async *evaluate(context, genomeEntries) {
    const results = await context.evaluateIndependentBatch(
      Array.from(genomeEntries)
    )
    for (const result of results) yield toFitnessData(result)
  },
}

const createReproducer = () => ({
  async copyElites() {
    return []
  },
  async reproduce() {
    return []
  },
})

const notNeeded = () => {
  throw new Error('This population is only mutated')
}

const populationOptions = { ...defaultPopulationOptions, populationSize: 40 }

function serializePopulation(population: Population): string {
  return JSON.stringify(
    Array.from(
      population.genomeEntries(),
      ([speciesIndex, organismIndex, genome]) => [
        speciesIndex,
        organismIndex,
        genome.toFactoryOptions(),
      ]
    )
  )
}

/** Evaluate once and return each genome's fitness, as committed and as reported. */
async function evaluateOnce(
  population: Population,
  evaluator: Evaluator
): Promise<number[]> {
  const before = serializePopulation(population)
  await population.evaluate(createRNG('evaluation'))
  expect(serializePopulation(population)).toBe(before)

  return Array.from(population.organismValues(), ({ fitness, genome }) => {
    const records = evaluator.getTelemetry?.(genome)
    expect(records).toHaveLength(1)
    expect(records?.[0]?.values['xor.fitness']).toBe(fitness)
    if (fitness == null) throw new Error('Organism was not scored')
    return fitness
  })
}

describe('five-family evaluation transaction matrix', () => {
  test.each(Object.keys(algorithms) as AlgorithmName[])(
    '%s scores the same across schedules and worker layouts',
    async (name) => {
      const algorithm = algorithms[name]
      const genomeOptions = {
        ...algorithm.defaultOptions,
        outputActivation: Activation.Linear,
        // Let small ES and DES genomes develop networks whose scores differ.
        initialSearchDepth: 2,
        maxSearchDepth: 3,
        iterationLevel: 1,
        varianceThreshold: 0.05,
        divisionThreshold: 0.05,
        bandThreshold: 0.05,
      }
      const seedPopulation = algorithm.createPopulation(
        createReproducer,
        { environment: createEnvironment(), evaluate: notNeeded },
        undefined,
        populationOptions,
        { ...genomeOptions }
      )
      for (let round = 0; round < 100; round++) {
        await seedPopulation.mutate(createRNG(`layout:${name}:${round}`))
      }
      const factoryOptions = structuredClone(seedPopulation.toFactoryOptions())

      const evaluateWith = async (
        schedule: EvaluationSchedule,
        createWorker: () => AppWorker,
        threadCount: number
      ): Promise<number[]> => {
        const dispatcher = new Dispatcher(
          new WorkerPool({ createWorker, threadCount })
        )
        try {
          const environment = createEnvironment()
          const evaluator = new WorkerEvaluator(environment, {
            dispatcher,
            schedule,
          })
          const population = algorithm.createPopulation(
            createReproducer,
            evaluator,
            undefined,
            populationOptions,
            { ...genomeOptions },
            structuredClone(factoryOptions)
          )
          await dispatcher.broadcast(
            startWorker({
              algorithm: algorithm.id,
              environment: environment.toFactoryOptions(),
              config: population.configProvider.toJSON(),
              genomeOptions: population.genomeOptions,
              initConfig: population.initConfig,
            })
          )
          return await evaluateOnce(population, evaluator)
        } finally {
          await dispatcher.terminate()
        }
      }

      const evaluateLocal = (schedule: EvaluationSchedule) =>
        evaluateWith(
          schedule,
          () =>
            createInlineWorker((handler) => {
              registerWorker(handler, [algorithm], () => createEnvironment())
              handler.ready()
            }),
          1
        )
      const evaluateWorker = (
        schedule: EvaluationSchedule,
        threadCount: number
      ) =>
        evaluateWith(
          schedule,
          () =>
            new Worker(new URL('./fixtures/train.worker.ts', import.meta.url)),
          threadCount
        )

      const baseline = await evaluateLocal(
        new IndependentEvaluationSchedule({ pageSize: 1 })
      )
      expect(baseline).toHaveLength(40)
      expect(new Set(baseline).size).toBeGreaterThan(1)

      const results = await Promise.all([
        evaluateLocal(independentBatchSchedule),
        evaluateLocal(groupSchedule),
        evaluateWorker(new IndependentEvaluationSchedule({ pageSize: 1 }), 1),
        evaluateWorker(new IndependentEvaluationSchedule({ pageSize: 3 }), 3),
        evaluateWorker(independentBatchSchedule, 1),
        evaluateWorker(groupSchedule, 2),
      ])
      for (const result of results) expect(result).toEqual(baseline)
    },
    30_000
  )
})
