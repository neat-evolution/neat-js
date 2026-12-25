import { defaultNEATConfigOptions } from '@neat-evolution/core'
import { LocalEvaluator } from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import { expect, test } from 'vite-plus/test'

import {
  DESHyperNEATAlgorithm,
  defaultTopologyConfigOptions,
} from '../src/index.js'

test('a population without settings uses the defaults', async () => {
  const evaluator = new LocalEvaluator(DESHyperNEATAlgorithm, {
    description: { inputs: 2, outputs: 1 },
    isAsync: false,
    evaluate: (executor) => executor.forward([1, 1])[0] ?? 0,
    toFactoryOptions: () => null,
  })
  const population = DESHyperNEATAlgorithm.createPopulation(
    createReproducer,
    evaluator,
    undefined,
    { ...defaultPopulationOptions, populationSize: 4 },
    { ...DESHyperNEATAlgorithm.defaultOptions }
  )

  expect(population.configProvider.toJSON()).toEqual({
    neat: defaultTopologyConfigOptions,
    cppn: defaultNEATConfigOptions,
  })
  await population.mutate(createRNG('defaults:mutate'))
  await population.evaluate(createRNG('defaults:evaluate'))
  expect(population.best()?.fitness).toEqual(expect.any(Number))
})
