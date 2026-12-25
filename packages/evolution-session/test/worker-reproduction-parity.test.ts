import type { ConfigData, GenomeOptions } from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { Evaluator } from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultPopulationOptions,
  type Population,
  type PopulationOptions,
  type ReproducerFactory,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import {
  WorkerReproducer,
  type WorkerReproducerOptions,
} from '@neat-evolution/worker-reproducer'
import { describe, expect, test } from 'vite-plus/test'

import {
  getBuiltInEvolutionAlgorithmDefinition,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '../src/index.js'
import { createEnvironment } from '../src/xorTask.js'

const evaluator: Evaluator = {
  environment: createEnvironment() as Environment,
  async initGenomeFactory() {},
  evaluate() {
    throw new Error('Reproduction parity does not evaluate')
  },
}

const populationOptions = {
  ...defaultPopulationOptions,
  populationSize: 24,
  speciesTarget: 0,
  asexualReproductionProbability: 0.5,
  interspeciesReproductionProbability: 0.25,
}

function createPopulation(
  name: (typeof SUPPORTED_EVOLUTION_ALGORITHMS)[number],
  createReproducerForPopulation: ReproducerFactory<Population>,
  factoryOptions?: ReturnType<Population['toFactoryOptions']>,
  options: PopulationOptions = populationOptions
): Population {
  const definition = getBuiltInEvolutionAlgorithmDefinition(name)
  return definition.algorithm.createPopulation(
    createReproducerForPopulation as never,
    evaluator,
    definition.createDefaultConfigData() as ConfigData,
    options,
    definition.createDefaultGenomeOptions() as GenomeOptions,
    factoryOptions as never
  ) as Population
}

function workerFactory(
  options: WorkerReproducerOptions,
  reproducerRef: { current?: WorkerReproducer }
): ReproducerFactory<Population> {
  return (population) => {
    const reproducer = new WorkerReproducer(population, options)
    reproducerRef.current = reproducer
    return reproducer
  }
}

function serialize(population: Population): string {
  return JSON.stringify(population.toJSON())
}

describe('worker reproduction determinism', () => {
  test.each(SUPPORTED_EVOLUTION_ALGORITHMS)(
    '%s is equivalent locally and with one or three workers',
    async (name) => {
      const seedPopulation = createPopulation(name, createReproducer)
      await seedPopulation.mutate(createRNG(`parity:topology:${name}`))
      let fitness = 1
      for (const organism of seedPopulation.organismValues()) {
        organism.fitness = fitness++
      }
      const snapshot = structuredClone(seedPopulation.toFactoryOptions())

      const singleWorkerRef: { current?: WorkerReproducer } = {}
      const parallelRef: { current?: WorkerReproducer } = {}
      const baseOptions = {
        algorithmModuleSpecifier: seedPopulation.algorithm.moduleSpecifier,
        enableCustomState: seedPopulation.algorithm.enableCustomState,
        callTimeoutMs: 10_000,
        startupTimeoutMs: 10_000,
      }
      const local = createPopulation(
        name,
        createReproducer,
        structuredClone(snapshot)
      )
      const singleWorker = createPopulation(
        name,
        workerFactory({ ...baseOptions, threadCount: 1 }, singleWorkerRef),
        structuredClone(snapshot)
      )
      const parallel = createPopulation(
        name,
        workerFactory({ ...baseOptions, threadCount: 3 }, parallelRef),
        structuredClone(snapshot)
      )

      try {
        await Promise.all([
          local.evaluatorReady,
          singleWorker.evaluatorReady,
          parallel.evaluatorReady,
        ])
        await Promise.all([
          local.evolve(createRNG(`parity:evolve:${name}`)),
          singleWorker.evolve(createRNG(`parity:evolve:${name}`)),
          parallel.evolve(createRNG(`parity:evolve:${name}`)),
        ])
        expect(serialize(singleWorker)).toBe(serialize(local))
        expect(serialize(parallel)).toBe(serialize(local))
        if (name === 'DES-HyperNEAT') {
          const state = parallel.toFactoryOptions().state as {
            custom?: { uniqueCPPNStates?: unknown[] }
          }
          expect(state.custom?.uniqueCPPNStates?.length).toBeGreaterThan(0)
        }
      } finally {
        await Promise.all([
          singleWorkerRef.current?.terminate(),
          parallelRef.current?.terminate(),
        ])
      }
    },
    30_000
  )

  test('mutateOffspring=false preserves initialized genomes locally and in workers', async () => {
    const options: PopulationOptions = {
      ...populationOptions,
      populationSize: 8,
      asexualReproductionProbability: 1,
      interspeciesReproductionProbability: 0,
      mutateOffspring: false,
    }
    const seedPopulation = createPopulation(
      'NEAT',
      createReproducer,
      undefined,
      options
    )
    await seedPopulation.mutate(createRNG('no-offspring-mutation:initial'))
    const initialized = new Set(
      Array.from(seedPopulation.organismValues(), ({ genome }) =>
        JSON.stringify(genome.toFactoryOptions())
      )
    )
    let fitness = 1
    for (const organism of seedPopulation.organismValues()) {
      organism.fitness = fitness++
    }
    const snapshot = structuredClone(seedPopulation.toFactoryOptions())
    const workerRef: { current?: WorkerReproducer } = {}
    const baseOptions = {
      algorithmModuleSpecifier: seedPopulation.algorithm.moduleSpecifier,
      enableCustomState: seedPopulation.algorithm.enableCustomState,
      callTimeoutMs: 10_000,
      startupTimeoutMs: 10_000,
      threadCount: 1,
    }
    const local = createPopulation(
      'NEAT',
      createReproducer,
      structuredClone(snapshot),
      options
    )
    const worker = createPopulation(
      'NEAT',
      workerFactory(baseOptions, workerRef),
      structuredClone(snapshot),
      options
    )

    try {
      await Promise.all([local.evaluatorReady, worker.evaluatorReady])
      await Promise.all([
        local.evolve(createRNG('no-offspring-mutation:evolve')),
        worker.evolve(createRNG('no-offspring-mutation:evolve')),
      ])
      expect(serialize(worker)).toBe(serialize(local))
      for (const organism of local.organismValues()) {
        expect(
          initialized.has(JSON.stringify(organism.genome.toFactoryOptions()))
        ).toBe(true)
      }
    } finally {
      await workerRef.current?.terminate()
    }
  }, 30_000)
})
