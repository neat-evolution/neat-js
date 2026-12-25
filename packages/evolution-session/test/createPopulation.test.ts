import type { AnyErasedAlgorithm } from '@neat-evolution/core'
import * as cppn from '@neat-evolution/cppn'
import * as desHyperNEAT from '@neat-evolution/des-hyperneat'
import * as esHyperNEAT from '@neat-evolution/es-hyperneat'
import { LocalEvaluator } from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import * as hyperNEAT from '@neat-evolution/hyperneat'
import * as neat from '@neat-evolution/neat'
import { describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'

const population = { ...defaultPopulationOptions, populationSize: 2 }
const createEvaluator = (algorithm: AnyErasedAlgorithm, inputs: number) =>
  new LocalEvaluator(algorithm, {
    description: { inputs, outputs: 1 },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate: () => 0,
  })

/** The two ways to make a population, both with the exported defaults themselves. */
const create = {
  NEAT: (e) =>
    neat.createPopulation(
      createReproducer,
      e,
      {},
      population,
      neat.defaultNEATGenomeOptions
    ),
  CPPN: (e) =>
    cppn.createPopulation(
      createReproducer,
      e,
      {},
      population,
      cppn.defaultCPPNGenomeOptions
    ),
  HyperNEAT: (e) =>
    hyperNEAT.createPopulation(
      createReproducer,
      e,
      {},
      population,
      hyperNEAT.defaultHyperNEATGenomeOptions
    ),
  'ES-HyperNEAT': (e) =>
    esHyperNEAT.createPopulation(
      createReproducer,
      e,
      {},
      population,
      esHyperNEAT.defaultESHyperNEATGenomeOptions
    ),
  'DES-HyperNEAT': (e) =>
    desHyperNEAT.createPopulation(
      createReproducer,
      e,
      {},
      {},
      population,
      desHyperNEAT.defaultDESHyperNEATGenomeOptions
    ),
} satisfies Record<AlgorithmName, (evaluator: LocalEvaluator<null>) => unknown>

describe('a population leaves the default options alone', () => {
  test.each(Object.keys(algorithms) as AlgorithmName[])('%s', async (name) => {
    const algorithm: (typeof algorithms)[AlgorithmName] = algorithms[name]
    const before = structuredClone(algorithm.defaultOptions)

    create[name](createEvaluator(algorithm, 3))
    algorithm.createPopulation(
      createReproducer,
      createEvaluator(algorithm, 2),
      undefined,
      population,
      algorithm.defaultOptions as never
    )

    expect(algorithm.defaultOptions).toEqual(before)
  })
})
