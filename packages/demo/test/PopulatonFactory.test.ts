import { defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import {
  type AnyAlgorithm,
  type FitnessData,
  LocalEvaluator,
} from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultEvolutionOptions,
  defaultPopulationOptions,
  evolve,
  Population,
  type PopulationOptions,
} from '@neat-evolution/evolution'
import {
  defaultNEATGenomeOptions,
  NEATAlgorithm,
  type NEATConfig,
  NEATGenome,
  type NEATGenomeOptions,
  type NEATPopulation,
  type NEATReproducerFactory,
} from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'
import { beforeEach, describe, expect, test } from 'vite-plus/test'

import {
  genomeActions,
  genomeConnections,
  genomeFactoryOptions,
} from './fixtures/debugOutput.js'

describe('PopulationFactory', () => {
  let evaluator: LocalEvaluator<SharedArrayBuffer>
  let algorithm: typeof NEATAlgorithm
  let configProvider: NEATConfig
  let population: NEATPopulation
  let populationOptions: PopulationOptions
  let genomeOptions: NEATGenomeOptions
  const neatCreateReproducer =
    createReproducer as unknown as NEATReproducerFactory

  beforeEach(async () => {
    const datasetOptions = {
      ...defaultDatasetOptions,
      dataset: new URL('../generated/iris', import.meta.url).pathname,
      validationFraction: 0.1,
      testFraction: 0.1,
    }
    algorithm = NEATAlgorithm

    const dataset = await loadDataset(datasetOptions)
    const environment = new DatasetEnvironment(dataset)
    evaluator = new LocalEvaluator(algorithm as AnyAlgorithm, environment)

    configProvider = algorithm.createConfig({ neat: defaultNEATConfigOptions })
    populationOptions = { ...defaultPopulationOptions }

    genomeOptions = {
      ...defaultNEATGenomeOptions,
    }
    // 1. Create a population
    population = new Population(
      neatCreateReproducer,
      evaluator,
      algorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      evaluator.environment.description
    )

    const evolutionOptions = {
      ...defaultEvolutionOptions,
      secondsLimit: 1,
      iterations: 10,
    }

    // 2. Mutate it 50 times
    for (let i = 0; i < 50; i++) {
      await population.mutate(createRNG('test'))
    }

    // 3. Evolve it for 10 iterations
    await evolve(population as never, evolutionOptions as never)
  })

  test('population.toJSON', async () => {
    const data = population.toJSON()
    expect(data).toBeDefined()
  })

  test('population.best().toJSON', async () => {
    const data = population.best()?.toJSON()
    expect(data).toBeDefined()
  })

  test('population.toFactoryOptions', () => {
    const factoryOptions = population.toFactoryOptions()
    expect(factoryOptions).toBeDefined()
  })

  test('hydrate population from factoryOptions', () => {
    const factoryOptions = population.toFactoryOptions()
    const hydratedPopulation: NEATPopulation = new Population(
      neatCreateReproducer,
      evaluator,
      algorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      evaluator.environment.description,
      factoryOptions
    )
    const data = population.toJSON()
    const hydratedData = hydratedPopulation.toJSON()
    expect(hydratedData.factoryOptions.species).toEqual(
      data.factoryOptions.species
    )
    expect(hydratedPopulation.toJSON()).toEqual(population.toJSON())
  })

  test('hydrate population from data', () => {
    const data = population.toJSON()
    const hydratedPopulation: NEATPopulation = new Population(
      neatCreateReproducer,
      evaluator,
      algorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      evaluator.environment.description,
      data.factoryOptions
    )
    const hydratedData = hydratedPopulation.toJSON()
    expect(hydratedData).toEqual(data)
  })

  test('hydrate genome from data', () => {
    const genome = new NEATGenome(
      configProvider,
      algorithm.createState(),
      genomeOptions,
      evaluator.environment.description,
      genomeFactoryOptions
    )
    expect(genome.toFactoryOptions()).toEqual(genomeFactoryOptions)
  })

  test('hydrates an executable genome from serialized factory data', async () => {
    const genome = new NEATGenome(
      configProvider,
      algorithm.createState(),
      genomeOptions,
      evaluator.environment.description,
      genomeFactoryOptions
    )
    // hidden nodes
    expect(genome.hiddenNodes.size).toBe(
      genomeFactoryOptions.hiddenNodes.length
    )

    // links
    expect(genome.links.size).toBe(genomeFactoryOptions.links.length)

    // connections
    const connections = Array.from(genome.connections.connections())
    expect(connections).toHaveLength(genomeConnections.length)

    // sortTopologically
    const actions = Array.from(genome.connections.sortTopologically())
    expect(actions).toHaveLength(genomeActions.length)

    // evaluate
    const transaction = evaluator.evaluate(
      [[0, 0, genome]] as never,
      createRNG('test')
    )
    const fitnessResults: FitnessData[] = []
    for await (const fitnessData of transaction) {
      fitnessResults.push(fitnessData)
    }
    transaction.commit()

    const fitness = fitnessResults[0]?.[2]
    expect(fitness).toBeDefined()
    expect(Number.isFinite(fitness)).toBe(true)
  })

  test('evaluate', async () => {
    const genome = population.best()?.genome
    expect(genome).toBeDefined()
    if (!genome) {
      throw new Error('hydratedGenome is undefined')
    }

    const factoryOptions = population.toFactoryOptions()
    const hydratedPopulation: NEATPopulation = new Population(
      neatCreateReproducer,
      evaluator,
      algorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      evaluator.environment.description,
      factoryOptions
    )
    const hydratedGenome = hydratedPopulation.best()?.genome
    expect(hydratedGenome).toBeDefined()
    if (!hydratedGenome) {
      throw new Error('hydratedGenome is undefined')
    }

    const phenotypeData = [0, 0, genome] as const
    const hydratedPhenotypeData = [1, 1, hydratedGenome] as const

    const transaction = evaluator.evaluate(
      [phenotypeData, hydratedPhenotypeData] as never,
      createRNG('test')
    )
    const fitnessResults: FitnessData[] = []
    for await (const fitnessData of transaction) {
      fitnessResults.push(fitnessData)
    }
    transaction.commit()

    expect(fitnessResults[0]?.[2]).toBeDefined()
    expect(fitnessResults[0]?.[2]).toBeCloseTo(fitnessResults[1]?.[2] as number)
  })
})
