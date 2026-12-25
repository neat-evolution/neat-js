import { Worker } from 'node:worker_threads'

import {
  type AnyErasedAlgorithm,
  defaultNEATConfigOptions,
} from '@neat-evolution/core'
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
  createInlineWorker,
  Dispatcher,
  WorkerFailedError,
  WorkerPool,
} from '@neat-evolution/worker-runtime'
import { afterEach, describe, expect, test } from 'vite-plus/test'

import { WorkerReproducer } from '../src/index.js'
import {
  algorithms,
  crash,
  registerTestReproducer,
  start,
} from './fixtures/parts.js'

type AnyPopulation = Population<any>

const evaluator: Evaluator = {
  environment: {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    evaluate: () => 0,
    toFactoryOptions: () => null,
  },
  evaluate() {
    throw new Error('These tests only breed')
  },
}

const populationOptions: PopulationOptions = {
  ...defaultPopulationOptions,
  populationSize: 24,
  speciesTarget: 0,
  asexualReproductionProbability: 0.5,
  interspeciesReproductionProbability: 0.25,
}

const dispatchers: Dispatcher[] = []

function startThreads(threadCount: number): Dispatcher {
  const dispatcher = new Dispatcher(
    new WorkerPool({
      createWorker: () =>
        new Worker(new URL('./fixtures/reproduce.worker.ts', import.meta.url)),
      threadCount,
    })
  )
  dispatchers.push(dispatcher)
  return dispatcher
}

function startInline(): Dispatcher {
  const dispatcher = new Dispatcher(
    new WorkerPool({
      createWorker: () =>
        createInlineWorker((handler) => {
          registerTestReproducer(handler)
          handler.ready()
        }),
      threadCount: 1,
    })
  )
  dispatchers.push(dispatcher)
  return dispatcher
}

function createPopulation(
  algorithm: (typeof algorithms)[number],
  factory: ReproducerFactory<AnyPopulation>,
  snapshot?: ReturnType<AnyPopulation['toFactoryOptions']>,
  options: PopulationOptions = populationOptions
): AnyPopulation {
  return algorithm.createPopulation(
    factory,
    evaluator,
    { neat: defaultNEATConfigOptions, cppn: defaultNEATConfigOptions },
    { ...options },
    structuredClone(algorithm.defaultOptions),
    structuredClone(snapshot)
  )
}

async function createWorkerPopulation(
  algorithm: (typeof algorithms)[number],
  dispatcher: Dispatcher,
  snapshot: ReturnType<AnyPopulation['toFactoryOptions']>,
  options?: PopulationOptions
): Promise<AnyPopulation> {
  const population = createPopulation(
    algorithm,
    (created) => new WorkerReproducer(created, { dispatcher }),
    snapshot,
    options
  )
  await dispatcher.broadcast(
    start({
      algorithm: algorithm.id,
      config: population.configProvider.toJSON(),
      genomeOptions: population.genomeOptions,
      initConfig: population.initConfig,
    })
  )
  return population
}

/** A population with varied genomes and a different fitness for each organism. */
async function createParents(
  algorithm: (typeof algorithms)[number],
  options?: PopulationOptions
) {
  const parents = createPopulation(
    algorithm,
    createReproducer,
    undefined,
    options
  )
  await parents.mutate(createRNG(`parents:${algorithm.id}`))
  let fitness = 1
  for (const organism of parents.organismValues()) organism.fitness = fitness++
  return parents.toFactoryOptions()
}

const serialize = (population: AnyPopulation): string =>
  JSON.stringify(population.toJSON())

function algorithmNamed(id: AnyErasedAlgorithm['id']) {
  const algorithm = algorithms.find((candidate) => candidate.id === id)
  if (algorithm == null) throw new Error(`Unknown algorithm ${id}`)
  return algorithm
}

describe('WorkerReproducer', () => {
  afterEach(async () => {
    await Promise.all(dispatchers.splice(0).map((d) => d.terminate()))
  })

  test.each(algorithms.map(({ id }) => id))(
    '%s breeds the same generation with and without workers',
    async (id) => {
      const algorithm = algorithmNamed(id)
      const parents = await createParents(algorithm)
      const local = createPopulation(algorithm, createReproducer, parents)
      const others = await Promise.all(
        [startInline(), startThreads(1), startThreads(3)].map((dispatcher) =>
          createWorkerPopulation(algorithm, dispatcher, parents)
        )
      )

      await local.evolve(createRNG('breed'))
      for (const population of others) {
        await population.evolve(createRNG('breed'))
        expect(serialize(population)).toBe(serialize(local))
      }
    },
    30_000
  )

  test('gives every link of DES-HyperNEAT a CPPN state on the main thread', async () => {
    const algorithm = algorithmNamed('des-hyperneat')
    const population = await createWorkerPopulation(
      algorithm,
      startInline(),
      await createParents(algorithm)
    )
    await population.evolve(createRNG('breed'))

    const state = population.toFactoryOptions().state as {
      custom?: { uniqueCPPNStates?: unknown[] }
    }
    expect(state.custom?.uniqueCPPNStates?.length).toBeGreaterThan(0)
  })

  test('copies offspring as they are when they are not to be mutated', async () => {
    const algorithm = algorithmNamed('neat')
    const options: PopulationOptions = {
      ...populationOptions,
      populationSize: 8,
      asexualReproductionProbability: 1,
      interspeciesReproductionProbability: 0,
      mutateOffspring: false,
    }
    const parents = await createParents(algorithm, options)
    const genomesOf = (population: AnyPopulation) =>
      Array.from(population.organismValues(), ({ genome }) =>
        JSON.stringify(genome.toFactoryOptions())
      )
    const before = new Set(
      genomesOf(createPopulation(algorithm, createReproducer, parents, options))
    )
    const population = await createWorkerPopulation(
      algorithm,
      startInline(),
      parents,
      options
    )
    await population.evolve(createRNG('breed'))

    expect(genomesOf(population).filter((g) => !before.has(g))).toEqual([])
  })

  test('fails with the error of a worker that breaks', async () => {
    const algorithm = algorithmNamed('neat')
    const dispatcher = startThreads(2)
    const population = await createWorkerPopulation(
      algorithm,
      dispatcher,
      await createParents(algorithm)
    )

    await expect(dispatcher.call(crash(null))).rejects.toThrow(
      'the worker broke'
    )
    await expect(population.evolve(createRNG('breed'))).rejects.toBeInstanceOf(
      WorkerFailedError
    )
  })

  test('fails when its workers are closed', async () => {
    const algorithm = algorithmNamed('neat')
    const dispatcher = startThreads(1)
    const population = await createWorkerPopulation(
      algorithm,
      dispatcher,
      await createParents(algorithm)
    )
    const breeding = population.evolve(createRNG('breed'))
    const failure = expect(breeding).rejects.toThrow()
    await dispatcher.terminate()

    await failure
  })

  test('rejects an unusable page size', () => {
    expect(() =>
      createPopulation(
        algorithmNamed('neat'),
        (population) =>
          new WorkerReproducer(population, {
            dispatcher: startInline(),
            mutationPageSize: 0,
          })
      )
    ).toThrow('mutationPageSize must be a positive integer')
  })
})
