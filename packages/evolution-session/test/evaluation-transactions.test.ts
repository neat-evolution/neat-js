import {
  Activation,
  type AnyGenome,
  type GenomeUpdate,
  toFitnessData,
} from '@neat-evolution/core'
import {
  type EvaluationSchedule,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import { LocalEvaluator } from '@neat-evolution/evaluator'
import {
  defaultPopulationOptions,
  type Population,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  EvolutionSession,
  getBuiltInEvolutionAlgorithmDefinition,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '../src/index.js'
import {
  createEnvironment,
  type XOREnvironmentOptions,
} from '../src/xorTask.js'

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

function createTrainingConfig(
  name: (typeof SUPPORTED_EVOLUTION_ALGORITHMS)[number]
): Record<string, unknown> {
  const definition = getBuiltInEvolutionAlgorithmDefinition(name)
  const config = definition.createDefaultConfigData() as {
    neat: Record<string, unknown>
    cppn?: Record<string, unknown>
  }
  const isolateLinkAddition = (
    source: Record<string, unknown>,
    addLinkProbability: number
  ) => ({
    ...source,
    addNodeProbability: 0,
    addLinkProbability,
    mutateLinkWeightProbability: 0,
    removeNodeProbability: 0,
    removeLinkProbability: 0,
  })

  return {
    ...config,
    neat: isolateLinkAddition(config.neat, name === 'DES-HyperNEAT' ? 0 : 1),
    ...(config.cppn == null
      ? {}
      : { cppn: isolateLinkAddition(config.cppn, 1) }),
  }
}

function createTrackedAlgorithm(
  definition: ReturnType<typeof getBuiltInEvolutionAlgorithmDefinition>
) {
  const writebackTargets: AnyGenome[] = []
  const algorithm = {
    ...definition.algorithm,
    applyGenomeUpdate(genome: AnyGenome, update: GenomeUpdate) {
      writebackTargets.push(genome)
      definition.algorithm.applyGenomeUpdate(genome as never, update)
    },
  }
  return { algorithm, writebackTargets }
}

function expectWritebackRouting(
  inheritedGenomes: Set<AnyGenome>,
  writebackTargets: AnyGenome[],
  inheritance: XOREnvironmentOptions['training']
): void {
  const inheritedTargets = writebackTargets.filter((genome) =>
    inheritedGenomes.has(genome)
  )
  if (inheritance === 'baldwinian') {
    expect(writebackTargets).toEqual([])
    return
  }

  // One clone preflight followed by one real writeback per genome.
  expect(writebackTargets).toHaveLength(inheritedGenomes.size * 2)
  expect(inheritedTargets).toHaveLength(inheritedGenomes.size)
  expect(new Set(inheritedTargets)).toEqual(inheritedGenomes)
}

const createReproducer = () => ({
  async copyElites() {
    return []
  },
  async reproduce() {
    return []
  },
})

const cases = SUPPORTED_EVOLUTION_ALGORITHMS.flatMap((algorithm) =>
  (['independent', 'independent-batch', 'group'] as const).flatMap((mode) =>
    (['baldwinian', 'lamarckian'] as const).map((inheritance) => ({
      algorithm,
      inheritance,
      mode,
    }))
  )
)

describe('five-family evaluation transaction matrix', () => {
  test.each(cases)('local $algorithm $mode $inheritance routing', async ({
    algorithm: name,
    mode,
    inheritance,
  }) => {
    const definition = getBuiltInEvolutionAlgorithmDefinition(name)
    const { algorithm, writebackTargets } = createTrackedAlgorithm(definition)
    const environmentOptions: XOREnvironmentOptions = {
      training: inheritance,
    }
    const evaluator = new LocalEvaluator(
      algorithm,
      createEnvironment(environmentOptions),
      {
        ...(mode === 'group'
          ? { schedule: groupSchedule }
          : mode === 'independent-batch'
            ? { schedule: independentBatchSchedule }
            : {}),
        runtimeConfig: {
          executorModuleSpecifier: '@neat-evolution/executor/backprop',
        },
      }
    )
    const genomeOptions = {
      ...(definition.createDefaultGenomeOptions() as object),
      enableBackprop: true,
      outputActivation: Activation.Linear,
      useBias: true,
    }
    const population = definition.algorithm.createPopulation(
      createReproducer as never,
      evaluator,
      createTrainingConfig(name) as never,
      { ...defaultPopulationOptions, populationSize: 2 },
      genomeOptions as never
    ) as Population
    await population.mutate(createRNG(`local-topology:${name}:${mode}`))
    const inheritedGenomes = new Set(
      Array.from(population.genomeEntries(), (entry) => entry[2])
    )
    const before = serializePopulation(population)

    await population.evaluate(createRNG(`local:${name}:${mode}:${inheritance}`))

    const after = serializePopulation(population)
    if (inheritance === 'baldwinian') expect(after).toBe(before)
    expectWritebackRouting(inheritedGenomes, writebackTargets, inheritance)
    expect(population.best()?.fitness).toEqual(expect.any(Number))
  })

  test.each(cases)('worker $algorithm $mode $inheritance routing', async ({
    algorithm: name,
    mode,
    inheritance,
  }) => {
    const definition = getBuiltInEvolutionAlgorithmDefinition(name)
    const { algorithm, writebackTargets } = createTrackedAlgorithm(definition)
    const environmentOptions: XOREnvironmentOptions = {
      training: inheritance,
    }
    const manager = new EvolutionSession({
      algorithm: {
        algorithm: algorithm as never,
        configData: createTrainingConfig(name) as never,
        genomeOptions: {
          ...(definition.createDefaultGenomeOptions() as object),
          enableBackprop: true,
          outputActivation: Activation.Linear,
          useBias: true,
        } as never,
      },
      task: {
        kind: 'module',
        descriptor: createEnvironment(environmentOptions),
        moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
      },
      evaluation: {
        backend: {
          kind: 'workers',
          executorModuleSpecifier: '@neat-evolution/executor/backprop',
          threadCount: 1,
        },
        ...(mode === 'group'
          ? { schedule: { kind: 'custom', schedule: groupSchedule } as const }
          : mode === 'independent-batch'
            ? {
                schedule: {
                  kind: 'custom',
                  schedule: independentBatchSchedule,
                } as const,
              }
            : {}),
      },
      population: { options: { populationSize: 2 } },
      evolution: { initialMutations: 0 },
      rng: createRNG(`worker:${name}:${mode}:${inheritance}`),
    })

    try {
      await manager.init()
      const population = manager.currentPopulation
      if (population == null) throw new Error('Population not initialized')
      await population.mutate(createRNG(`worker-topology:${name}:${mode}`))
      const inheritedGenomes = new Set(
        Array.from(population.genomeEntries(), (entry) => entry[2])
      )
      const before = serializePopulation(population)

      await population.evaluate(
        createRNG(`worker-evaluation:${name}:${mode}:${inheritance}`)
      )

      const after = serializePopulation(population)
      if (inheritance === 'baldwinian') expect(after).toBe(before)
      expectWritebackRouting(inheritedGenomes, writebackTargets, inheritance)
      expect(population.best()?.fitness).toEqual(expect.any(Number))
    } finally {
      await manager.terminate()
    }
  })

  test.each(
    SUPPORTED_EVOLUTION_ALGORITHMS
  )('%s produces the same Lamarckian update across schedules and worker layouts', async (name) => {
    const definition = getBuiltInEvolutionAlgorithmDefinition(name)
    const environmentOptions: XOREnvironmentOptions = {
      training: 'lamarckian',
      learningRate: 1e-6,
    }
    const genomeOptions = {
      ...(definition.createDefaultGenomeOptions() as object),
      enableBackprop: true,
      outputActivation: Activation.Linear,
      useBias: true,
    }
    const populationOptions = {
      ...defaultPopulationOptions,
      populationSize: 6,
    }
    const configData = createTrainingConfig(name)
    const seedPopulation = definition.algorithm.createPopulation(
      createReproducer as never,
      new LocalEvaluator(
        definition.algorithm,
        createEnvironment({ training: 'baldwinian' })
      ),
      configData as never,
      populationOptions,
      genomeOptions as never
    ) as Population
    await seedPopulation.mutate(createRNG(`layout-topology:${name}`))
    const populationFactoryOptions = structuredClone(
      seedPopulation.toFactoryOptions()
    )
    const evaluationSeed = `layout-evaluation:${name}`

    const evaluateLocal = async (
      schedule: EvaluationSchedule
    ): Promise<string> => {
      const evaluator = new LocalEvaluator(
        definition.algorithm,
        createEnvironment(environmentOptions),
        {
          schedule,
          runtimeConfig: {
            executorModuleSpecifier: '@neat-evolution/executor/backprop',
          },
        }
      )
      const population = definition.algorithm.createPopulation(
        createReproducer as never,
        evaluator,
        configData as never,
        populationOptions,
        genomeOptions as never,
        structuredClone(populationFactoryOptions) as never
      ) as Population
      await population.evaluate(createRNG(evaluationSeed))
      return serializePopulation(population)
    }

    const evaluateWorker = async (
      schedule: EvaluationSchedule,
      threadCount: number
    ): Promise<string> => {
      const manager = new EvolutionSession({
        algorithm: {
          definition,
          configData: configData as never,
          genomeOptions: genomeOptions as never,
        },
        task: {
          kind: 'module',
          descriptor: createEnvironment(environmentOptions),
          moduleSpecifier: '@neat-evolution/evolution-session/xor-task',
        },
        evaluation: {
          schedule: { kind: 'custom', schedule },
          backend: {
            kind: 'workers',
            executorModuleSpecifier: '@neat-evolution/executor/backprop',
            threadCount,
          },
        },
        population: {
          options: populationOptions,
          factoryOptions: structuredClone(populationFactoryOptions) as never,
        },
        evolution: { initialMutations: 0 },
        rng: createRNG(`layout-manager:${name}:${threadCount}`),
      })
      try {
        await manager.init()
        const population = manager.currentPopulation
        if (population == null) throw new Error('Population not initialized')
        await population.evaluate(createRNG(evaluationSeed))
        return serializePopulation(population)
      } finally {
        await manager.terminate()
      }
    }

    const baseline = await evaluateLocal(
      new IndependentEvaluationSchedule({ pageSize: 1 })
    )
    const results = await Promise.all([
      evaluateLocal(independentBatchSchedule),
      evaluateLocal(groupSchedule),
      evaluateWorker(new IndependentEvaluationSchedule({ pageSize: 1 }), 1),
      evaluateWorker(new IndependentEvaluationSchedule({ pageSize: 3 }), 3),
      evaluateWorker(groupSchedule, 2),
    ])

    for (const result of results) expect(result).toBe(baseline)
  })
})
