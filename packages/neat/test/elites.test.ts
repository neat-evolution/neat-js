import {
  defaultPopulationOptions,
  type PopulationOptions,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createPopulation,
  defaultNEATGenomeOptions,
  type NEATGenome,
  type NEATPopulation,
} from '../src/index.ts'
import { createEvaluator, createReproducer } from './fixtures/localParts.ts'

/** A score between 0 and 1 that is the same each time. */
const evaluator = createEvaluator({
  description: { inputs: 2, outputs: 1 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor) => executor.forward([1, -0.5])[0] ?? 0,
})

const createScored = async (
  options: Partial<PopulationOptions>,
  scoredBy = evaluator
) => {
  const population = createPopulation(
    createReproducer,
    scoredBy,
    {},
    { ...defaultPopulationOptions, populationSize: 30, ...options },
    defaultNEATGenomeOptions
  )
  await population.start(createRNG('start'))
  await population.evaluate(createRNG('evaluate'))
  return population
}

const scores = (population: NEATPopulation): number[] =>
  Array.from(population.organismValues(), ({ fitness }) => fitness ?? NaN).sort(
    (a, b) => b - a
  )

describe('elites', () => {
  test('are copied unchanged', async () => {
    const population = await createScored({ elites: 5, speciesTarget: 1 })
    const best = scores(population).slice(0, 5)
    await population.evolve(createRNG('evolve'))
    await population.evaluate(createRNG('evaluate'))
    expect(population.species.size).toBe(1)
    expect(scores(population)).toEqual(expect.arrayContaining(best))
  })

  test('keep the best network, also when its species would get no children', async () => {
    const population = await createScored({ speciesTarget: 30 })
    // Every network gets a species of its own.
    population.speciationThreshold = 0
    await population.evolve(createRNG('evolve'))
    expect(population.species.size).toBe(30)

    // The best species stopped improving, so it counts for a fifth: less than all the others.
    const [best, ...others] = population.species.values()
    if (best == null) throw new Error('Expected species')
    best.speciesState.currentAge = 100
    best.speciesState.lifetimeBestFitness = 2
    for (const organism of best.organisms) organism.fitness = 1
    others.forEach((species, i) => {
      for (const organism of species.organisms) {
        organism.fitness = i < 14 ? 0.99 : 0.5
      }
    })
    const network = JSON.stringify(best.organisms[0]?.genome.toFactoryOptions())

    await population.evolve(createRNG('evolve again'))
    expect(population.size).toBe(30)
    expect(
      Array.from(population.organismValues(), ({ genome }) =>
        JSON.stringify(genome.toFactoryOptions())
      )
    ).toContain(network)
  })

  test('can be switched off', async () => {
    const population = await createScored({ elites: 0 })
    await population.evolve(createRNG('evolve'))
    for (const { elites } of population.species.values()) {
      expect(elites).toBe(0)
    }
  })
})

describe('heroes', () => {
  /** The score from before, and as much again that is luck. */
  const luckyEvaluator = createEvaluator({
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate: (executor, context) =>
      (executor.forward([1, -0.5])[0] ?? 0) + (context?.rng?.gen() ?? 0),
  })

  const evolve = async (population: NEATPopulation, seeds: string) => {
    for (const seed of seeds) {
      await population.evolve(createRNG(`evolve ${seed}`))
      await population.evaluate(createRNG(`evaluate ${seed}`))
    }
  }

  const networkOf = (organism: { genome: NEATGenome }): string =>
    JSON.stringify(organism.genome.toFactoryOptions())

  test('change nothing when a network always gets the same score', async () => {
    const without = await createScored({})
    const heroes = await createScored({ heroes: 10 })
    await evolve(without, 'abcd')
    await evolve(heroes, 'abcd')
    expect(Array.from(heroes.organismValues(), networkOf)).toEqual(
      Array.from(without.organismValues(), networkOf)
    )
    expect(without.heroes()).toEqual([])
    const [hero] = heroes.heroes()
    expect(hero?.record.count).toBeGreaterThan(1)
    expect(hero?.skill).toBe(hero?.organism.fitness)
  })

  test('stay in spite of a bad last score, with all their scores', async () => {
    const population = await createScored({ heroes: 2 }, luckyEvaluator)
    await evolve(population, 'ab')
    const [hero] = population.heroes()
    if (hero == null) throw new Error('Expected a hero')
    const network = networkOf(hero.organism)
    hero.organism.record = { count: 40, mean: 1.9, squares: 3 }
    hero.organism.fitness = 0

    await evolve(population, 'c')
    const again = population
      .heroes()
      .find(({ organism }) => networkOf(organism) === network)
    expect(again?.record.count).toBe(41)
    expect(again?.skill).toBeLessThan(1.9)
  })

  test('do not hand their scores on to their children', async () => {
    const population = await createScored(
      { heroes: 3, asexualReproductionProbability: 1 },
      luckyEvaluator
    )
    await evolve(population, 'abc')
    const lived = Array.from(
      population.organismValues(),
      ({ record }) => record?.count ?? 0
    )
    expect(lived.filter((count) => count > 1)).toHaveLength(3)
    expect(lived.filter((count) => count === 1)).toHaveLength(27)
    expect(population.heroes()).toHaveLength(3)
  })

  test('stay when their species would get no children', async () => {
    const population = await createScored(
      { heroes: 4, speciesTarget: 30 },
      luckyEvaluator
    )
    population.speciationThreshold = 0
    await evolve(population, 'ab')
    expect(population.species.size).toBeGreaterThan(20)
    const heroes = population.heroes().map(({ organism }) => organism)
    for (const organism of population.organismValues()) {
      const isHero = heroes.includes(organism)
      organism.fitness = isHero ? 0 : 1
      if (isHero) organism.record = { count: 40, mean: 1.9, squares: 3 }
    }
    await population.evolve(createRNG('evolve c'))
    expect(population.size).toBe(30)
    expect(Array.from(population.organismValues(), networkOf)).toEqual(
      expect.arrayContaining(heroes.map(networkOf))
    )
  })
})
