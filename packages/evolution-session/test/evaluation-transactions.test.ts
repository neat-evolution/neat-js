import { Activation, toFitnessData } from '@neat-evolution/core'
import {
  type EvaluationSchedule,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import { type Evaluator, LocalEvaluator } from '@neat-evolution/evaluator'
import {
  defaultPopulationOptions,
  type Population,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  EvolutionSession,
  getBuiltInEvolutionAlgorithmDefinition,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '../src/index.js'
import { createEnvironment } from '../src/xorTask.js'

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
  test.each(SUPPORTED_EVOLUTION_ALGORITHMS)(
    '%s scores the same across schedules and worker layouts',
    async (name) => {
      const definition = getBuiltInEvolutionAlgorithmDefinition(name)
      const configData = definition.createDefaultConfigData()
      const genomeOptions = {
        ...(definition.createDefaultGenomeOptions() as object),
        outputActivation: Activation.Linear,
        // Let small ES and DES genomes develop networks whose scores differ.
        initialResolution: 2,
        maxResolution: 3,
        iterationLevel: 1,
        varianceThreshold: 0.05,
        divisionThreshold: 0.05,
        bandThreshold: 0.05,
      }
      const seedPopulation = definition.algorithm.createPopulation(
        createReproducer as never,
        new LocalEvaluator(definition.algorithm, createEnvironment()),
        configData as never,
        populationOptions,
        genomeOptions as never
      ) as Population
      for (let round = 0; round < 100; round++) {
        await seedPopulation.mutate(createRNG(`layout:${name}:${round}`))
      }
      const factoryOptions = structuredClone(seedPopulation.toFactoryOptions())

      const evaluateLocal = async (
        schedule: EvaluationSchedule
      ): Promise<number[]> => {
        const evaluator = new LocalEvaluator(
          definition.algorithm,
          createEnvironment(),
          { schedule }
        )
        const population = definition.algorithm.createPopulation(
          createReproducer as never,
          evaluator,
          configData as never,
          populationOptions,
          genomeOptions as never,
          structuredClone(factoryOptions) as never
        ) as Population
        return evaluateOnce(population, evaluator)
      }

      const evaluateWorker = async (
        schedule: EvaluationSchedule,
        threadCount: number
      ): Promise<number[]> => {
        const manager = new EvolutionSession({
          algorithm: {
            definition,
            configData: configData as never,
            genomeOptions: genomeOptions as never,
          },
          task: {
            kind: 'module',
            descriptor: createEnvironment(),
            moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
          },
          evaluation: {
            schedule: { kind: 'custom', schedule },
            backend: { kind: 'workers', threadCount },
          },
          population: {
            options: populationOptions,
            factoryOptions: structuredClone(factoryOptions) as never,
          },
          evolution: { initialMutations: 0 },
        })
        try {
          await manager.init()
          const population = manager.currentPopulation
          if (population == null) throw new Error('Population not initialized')
          return await evaluateOnce(population, population.evaluator)
        } finally {
          await manager.terminate()
        }
      }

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
