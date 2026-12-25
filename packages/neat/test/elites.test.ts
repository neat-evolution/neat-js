import { LocalEvaluator } from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultPopulationOptions,
  type PopulationOptions,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createPopulation,
  defaultNEATGenomeOptions,
  NEATAlgorithm,
  type NEATPopulation,
} from '../src/index.ts'

/** A score between 0 and 1 that is the same each time. */
const evaluator = new LocalEvaluator(NEATAlgorithm, {
  description: { inputs: 2, outputs: 1 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: (executor) => executor.forward([1, -0.5])[0] ?? 0,
})

const createScored = async (options: Partial<PopulationOptions>) => {
  const population = createPopulation(
    createReproducer,
    evaluator,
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
