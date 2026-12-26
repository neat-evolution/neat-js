import { Activation } from '@neat-evolution/core'
import * as cppn from '@neat-evolution/cppn'
import * as desHyperNEAT from '@neat-evolution/des-hyperneat'
import * as esHyperNEAT from '@neat-evolution/es-hyperneat'
import type { Evaluator } from '@neat-evolution/evaluator'
import { defaultPopulationOptions } from '@neat-evolution/evolution'
import * as hyperNEAT from '@neat-evolution/hyperneat'
import * as neat from '@neat-evolution/neat'
import { describe, expect, test } from 'vite-plus/test'

import { type AlgorithmName, algorithms } from '../src/algorithms.ts'

const population = { ...defaultPopulationOptions, populationSize: 2 }
const notNeeded = () => {
  throw new Error('These tests only make populations')
}
const createReproducer = () => ({ copyElites: notNeeded, reproduce: notNeeded })
const createEvaluator = (inputs: number, outputs = 2): Evaluator => ({
  environment: {
    description: { inputs, outputs },
    isAsync: false,
    toFactoryOptions: () => null,
    evaluate: notNeeded,
  },
  evaluate: notNeeded,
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
} satisfies Record<AlgorithmName, (evaluator: Evaluator) => unknown>

describe('a population leaves the default options alone', () => {
  test.each(Object.keys(algorithms) as AlgorithmName[])('%s', async (name) => {
    const algorithm: (typeof algorithms)[AlgorithmName] = algorithms[name]
    const before = structuredClone(algorithm.defaultOptions)

    create[name](createEvaluator(3))
    algorithm.createPopulation(
      createReproducer,
      createEvaluator(2),
      undefined,
      population,
      algorithm.defaultOptions as never
    )

    expect(algorithm.defaultOptions).toEqual(before)
  })
})

describe('one output with a softmax of its own, which is always 1', () => {
  const softmax = {
    outputActivation: Activation.Softmax,
    standaloneOutputActivation: Activation.Softmax,
  }

  test.each(Object.keys(algorithms) as AlgorithmName[])(
    '%s says which option to set',
    (name) => {
      const algorithm: (typeof algorithms)[AlgorithmName] = algorithms[name]
      const createWith = (outputActivation: object, outputs: number) =>
        algorithm.createPopulation(
          createReproducer,
          createEvaluator(2, outputs),
          undefined,
          population,
          { ...algorithm.defaultOptions, ...outputActivation } as never
        )

      expect(() => createWith(softmax, 1)).toThrow(
        name === 'CPPN'
          ? /`standaloneOutputActivation` in the genome options/
          : /`outputActivation` in the genome options/
      )
      expect(() => createWith(softmax, 2)).not.toThrow()
      expect(() =>
        createWith({ outputActivation: Activation.Sigmoid }, 1)
      ).not.toThrow()
    }
  )

  test.each(['HyperNEAT', 'ES-HyperNEAT', 'DES-HyperNEAT'] as const)(
    '%s has it by default, also in its own function',
    (name) => {
      expect(() => create[name](createEvaluator(2, 1))).toThrow(
        'Output 0 would always be 1'
      )
    }
  )
})
