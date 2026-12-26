import {
  defaultNEATConfigOptions,
  type InitConfig,
  type NEATConfigOptions,
} from '@neat-evolution/core'
import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import type { Evaluator } from '@neat-evolution/evaluator'
import {
  defaultPopulationOptions,
  Population,
  type PopulationOptions,
  type Species,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  type MockInstance,
  test,
  vi,
} from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultNEATGenomeOptions,
  NEATAlgorithm,
  type NEATConfig,
  type NEATContext,
  type NEATGenomeOptions,
  type NEATPopulation,
} from '../src/index.ts'
import { createEvaluator, createReproducer } from './fixtures/localParts.ts'

const createEnvironment = async () => {
  const options = {
    ...defaultDatasetOptions,
    validationFraction: 0.1,
    testFraction: 0.1,
    dataset: new URL('./fixtures/iris', import.meta.url).pathname,
  }
  const dataset = await loadDataset(options)
  const environment = new DatasetEnvironment(dataset)
  return environment
}

describe('Population class', () => {
  let configProvider: NEATConfig
  let populationOptions: PopulationOptions
  let genomeOptions: NEATGenomeOptions
  let environment: DatasetEnvironment
  let evaluator: Evaluator<SharedArrayBuffer>

  const initConfig: InitConfig = {
    // Match the Iris fixture used by the evaluator. A 1x1 phenotype produces
    // non-finite cross-entropy against the fixture's 4x3 examples.
    inputs: 4,
    outputs: 3,
  }

  beforeEach(async () => {
    configProvider = createConfig({ neat: defaultNEATConfigOptions })
    genomeOptions = defaultNEATGenomeOptions
    populationOptions = defaultPopulationOptions
    environment = await createEnvironment()
    evaluator = createEvaluator(environment)
  })

  test('should correctly initialize', () => {
    const population: NEATPopulation = new Population(
      createReproducer,
      evaluator,
      NEATAlgorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      initConfig
    )

    expect(population.species).toBeDefined()
    expect(population.species.size).toBe(1)
    expect(population.extinctSpecies).toBeDefined()
    expect(population.extinctSpecies.size).toBe(0)
    expect(population.stateProvider).toBeDefined()
    expect(population.algorithm.createPhenotype).toBe(createPhenotype)
    expect(population.algorithm.createGenome).toBe(createGenome)
    expect(population.algorithm.createState).toBe(createState)
    expect(population.evaluator).toBe(evaluator)
    expect(population.populationOptions).toEqual(populationOptions)
    expect(population.configProvider).toBe(configProvider)
    expect(population.genomeOptions).toEqual({
      ...genomeOptions,
    })
  })

  describe('Population.size', () => {
    let population: NEATPopulation
    beforeEach(() => {
      population = new Population(
        createReproducer,
        evaluator,
        NEATAlgorithm,
        configProvider,
        populationOptions,
        genomeOptions,
        initConfig
      )
    })

    test('should return the correct size', () => {
      expect(population.size).toBe(100)
    })
  })

  describe('Population.species.size', () => {
    let population: NEATPopulation
    beforeEach(async () => {
      population = new Population(
        createReproducer,
        evaluator,
        NEATAlgorithm,
        configProvider,
        populationOptions,
        genomeOptions,
        initConfig
      )
      for (let i = 0; i < 100; i++) {
        await population.mutate(createRNG('test'))
      }
      await population.evaluate(createRNG('test'))
    })

    test('should initialize with only one species', () => {
      let speciesCount = 0
      for (let i = 0; i < 100; i++) {
        population = new Population(
          createReproducer,
          evaluator,
          NEATAlgorithm,
          configProvider,
          populationOptions,
          genomeOptions,
          initConfig
        )
        speciesCount += population.species.size
      }
      expect(speciesCount).toBe(100)
    })
    test('should evolve more than one species', async () => {
      let speciesCount = 0
      for (let i = 0; i < 2; i++) {
        await population.evolve(createRNG('test'))
        await population.evaluate(createRNG('test'))
        speciesCount += population.species.size
      }
      expect(population.species.size).toBeLessThan(
        population.populationOptions.populationSize / 2
      )
      expect(speciesCount).toBeGreaterThan(1)
    })
  })

  describe('Population.start', () => {
    const startPopulation = async (neat: Partial<NEATConfigOptions>) => {
      const population: NEATPopulation = new Population(
        createReproducer,
        evaluator,
        NEATAlgorithm,
        createConfig({ neat }),
        populationOptions,
        genomeOptions,
        initConfig
      )
      const rounds = vi.fn(async () => {})
      await population.start(createRNG('start'), rounds)
      const genomes = Array.from(population.organismValues(), (o) => o.genome)
      return { population, rounds: rounds.mock.calls.length, genomes }
    }

    test('links every input to every output, each with its own weight', async () => {
      const { genomes, rounds } = await startPopulation({})
      const weights = genomes.flatMap((genome) =>
        Array.from(genome.links.values(), ({ weight }) => weight)
      )
      expect(genomes.every(({ links }) => links.size === 12)).toBe(true)
      expect(new Set(weights).size).toBe(1200)
      expect(Math.max(...weights.map(Math.abs))).toBeLessThanOrEqual(0.5)
      expect(rounds).toBe(0)
    })

    test('starts with fewer links and with mutations when told to', async () => {
      const { genomes, rounds } = await startPopulation({
        initialLinkProbability: 0.25,
        initialMutations: 5,
        addLinkProbability: 0,
        addNodeProbability: 1,
      })
      const links = genomes.reduce((sum, { links }) => sum + links.size, 0)
      expect(links / genomes.length).toBeGreaterThan(3)
      expect(links / genomes.length).toBeLessThan(12)
      expect(genomes.some(({ hiddenNodes }) => hiddenNodes.size > 1)).toBe(true)
      expect(rounds).toBe(5)
    })

    test('is new until it is scored', async () => {
      const { population } = await startPopulation({})
      expect(population.isNew).toBe(true)
      await population.evaluate(createRNG('test'))
      expect(population.isNew).toBe(false)
    })
  })

  describe('Population.evolve', () => {
    let population: NEATPopulation
    beforeEach(async () => {
      population = new Population(
        createReproducer,
        evaluator,
        NEATAlgorithm,
        configProvider,
        populationOptions,
        genomeOptions,
        initConfig
      )

      // mutate all genomes 50 times
      for (let i = 0; i < 50; i++) {
        await population.mutate(createRNG('test'))
      }
      await population.evaluate(createRNG('test'))
    })

    describe('Population.evolve species calls', () => {
      let speciesSpies: Array<Record<string, MockInstance>> = []

      beforeEach(() => {
        // Create spies for each species' methods
        for (const species of population.species.values()) {
          const spyObj = {
            adjustFitness: vi.spyOn(species, 'adjustFitness'),
            calculateOffsprings: vi.spyOn(species, 'calculateOffsprings'),
            retainBest: vi.spyOn(species, 'retainBest'),
            age: vi.spyOn(species, 'age'),
            removeOld: vi.spyOn(species, 'removeOld'),
          }
          speciesSpies.push(spyObj)
        }
      })

      afterEach(() => {
        // Clean up spies
        for (const spyObj of speciesSpies) {
          for (const spy of Object.values(spyObj)) {
            spy.mockRestore()
          }
        }
        speciesSpies = []
      })

      test.each([
        'adjustFitness',
        'calculateOffsprings',
        'retainBest',
        'age',
        'removeOld',
      ])('should call %s exactly once', async (methodName) => {
        await population.evolve(createRNG('test'))
        for (const spyObj of speciesSpies) {
          expect(spyObj[methodName]).toHaveBeenCalledTimes(1)
        }
      })

      test('should call methods in the correct order', async () => {
        await population.evolve(createRNG('test'))
        for (const spyObj of speciesSpies) {
          const orderedSpies: MockInstance[] = [
            spyObj.adjustFitness as MockInstance,
            spyObj.calculateOffsprings as MockInstance,
            spyObj.retainBest as MockInstance,
            spyObj.age as MockInstance,
            spyObj.removeOld as MockInstance,
          ]
          for (const [i, spy] of orderedSpies.entries()) {
            const nextSpy = orderedSpies[i + 1]
            if (nextSpy != null) {
              expect(spy.mock.invocationCallOrder[0]).toBeLessThan(
                (nextSpy.mock.invocationCallOrder[0] ?? 0) as number
              )
            }
          }
        }
      })
    })

    test('should update the number of new elites and offsprings for each species', async () => {
      const dataMap = new Map<
        Species<NEATContext>,
        { elites: number; offsprings: number }
      >()

      for (const species of population.species.values()) {
        dataMap.set(species, {
          elites: species.elites,
          offsprings: species.offsprings,
        })
      }

      await population.evolve(createRNG('test'))

      // Check that the elite count and offsprings count for each species is calculated correctly.
      let elitesChanged = false
      let offspringsChanges = false

      // simple check that something changed (potentially flaky)
      for (const species of population.species.values()) {
        const data = dataMap.get(species)
        if (data == null) {
          throw new Error('Species not found')
        }
        if (data.elites !== species.elites) {
          elitesChanged = true
        }
        if (data.offsprings !== species.offsprings) {
          offspringsChanges = true
        }
        if (elitesChanged && offspringsChanges) {
          break
        }
      }
      expect(elitesChanged).toBe(true)
      expect(offspringsChanges).toBe(true)
    })

    test.each([
      ['falls', 'few', 50, -1],
      ['rises', 'many', 0, 1],
    ])(
      'the species threshold %s when there are too %s species',
      async (_moves, _count, speciesTarget, direction) => {
        const before = population.speciationThreshold
        Object.assign(population.populationOptions, { speciesTarget })
        await population.evolve(createRNG('test'))
        expect(Math.sign(population.speciationThreshold - before)).toBe(
          direction
        )
      }
    )

    test('goes on from its own data as if it had never stopped', async () => {
      await population.evolve(createRNG('first'))
      await population.evaluate(createRNG('first'))
      const copy: NEATPopulation = new Population(
        createReproducer,
        evaluator,
        NEATAlgorithm,
        configProvider,
        populationOptions,
        genomeOptions,
        initConfig,
        JSON.parse(JSON.stringify(population.toFactoryOptions()))
      )
      expect(copy.toJSON()).toEqual(population.toJSON())

      for (const each of [population, copy]) {
        await each.evolve(createRNG('second'))
        await each.evaluate(createRNG('second'))
      }
      expect(copy.toJSON()).toEqual(population.toJSON())
    })

    test('leaves the given settings alone', async () => {
      const given = { ...defaultPopulationOptions }
      const own = new Population(
        createReproducer,
        evaluator,
        NEATAlgorithm,
        configProvider,
        given,
        genomeOptions,
        initConfig
      )
      await own.mutate(createRNG('test'))
      await own.evaluate(createRNG('test'))
      await own.evolve(createRNG('test'))
      expect(given).toEqual(defaultPopulationOptions)
    })
  })
})
