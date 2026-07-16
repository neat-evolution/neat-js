import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultESHyperNEATGenomeOptions,
} from '../src/index.js'
import { testCases } from './fixtures/find_connections/index.js'

const outputActivation = [
  [2, Activation.Softmax],
  [2, Activation.Softmax],
] as const

const createLifecycleGenome = () => {
  const fixture = testCases[0]
  if (fixture == null) throw new Error('Expected an ES-HyperNEAT fixture')

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 4 },
      hiddenActivation: Activation.Linear,
      outputActivation,
      enableBackprop: true,
      cppnLearningRate: 0.0123,
    },
    { inputs: 4, outputs: 2 },
    fixture.factoryOptions
  )
}

describe('ES-HyperNEAT genome lifecycle', () => {
  test('preserves its generator, search options, output groups, and inference', () => {
    const genome = createLifecycleGenome()
    const cloned = genome.clone()
    const crossed = genome.crossover(
      createLifecycleGenome(),
      2,
      1,
      createRNG('lifecycle')
    )
    const referencePhenotype = createPhenotype(genome)
    const referenceOutput = createTrainableExecutor(referencePhenotype).forward(
      [0.5]
    )

    for (const candidate of [cloned, crossed]) {
      expect(candidate.toFactoryOptions()).toEqual(genome.toFactoryOptions())
      expect(candidate.genomeOptions.outputActivation).toEqual(outputActivation)
      expect(candidate.genomeOptions.enableBackprop).toBe(true)
      expect(candidate.genomeOptions.cppnLearningRate).toBe(0.0123)
      expect(candidate.genomeOptions.iterationLevel).toBe(
        defaultESHyperNEATGenomeOptions.iterationLevel
      )
      expect(candidate.genomeOptions.maxResolution).toBe(
        defaultESHyperNEATGenomeOptions.maxResolution
      )

      const phenotype = createPhenotype(candidate)
      expect(phenotype.actions).toEqual(referencePhenotype.actions)
      expect(phenotype.outputActivationGroups).toEqual(outputActivation)
      expect(phenotype.coordinateMap?.linkCoords).toEqual(
        referencePhenotype.coordinateMap?.linkCoords
      )
      expect(phenotype.coordinateMap?.nodeCoords).toEqual(
        referencePhenotype.coordinateMap?.nodeCoords
      )

      const output = createTrainableExecutor(phenotype).forward([0.5])
      expect(output).toHaveLength(referenceOutput.length)
      for (let i = 0; i < output.length; i++) {
        expect(output[i]).toBeCloseTo(referenceOutput[i] as number, 14)
      }
    }
  })
})
