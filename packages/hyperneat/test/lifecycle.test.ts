import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultHyperNEATGenomeOptions,
} from '../src/index.ts'

const outputActivation = [
  [2, Activation.Softmax],
  [1, Activation.Linear],
] as const

const createLifecycleGenome = () =>
  createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 3 },
      inputConfig: [[0, -1]],
      outputConfig: [
        [-1, 1],
        [0, 1],
        [1, 1],
      ],
      hiddenLayerSizes: [],
      hiddenLayers: [],
      hiddenActivation: Activation.Linear,
      outputActivation,
      weightThreshold: 0.1,
    },
    { inputs: 4, outputs: 2 },
    {
      hiddenNodes: [],
      outputs: [
        [0, 0.5, Activation.Linear],
        [1, 0.25, Activation.Linear],
      ],
      links: [],
    }
  )

describe('HyperNEAT genome lifecycle', () => {
  test('preserves its generator, substrate options, output groups, and inference', () => {
    const genome = createLifecycleGenome()
    const cloned = genome.clone()
    const crossed = genome.crossover(
      createLifecycleGenome(),
      2,
      1,
      createRNG('lifecycle')
    )
    const referencePhenotype = createPhenotype(genome)
    const referenceOutput = createExecutor(referencePhenotype).forward([0.5])

    for (const candidate of [cloned, crossed]) {
      expect(candidate.toFactoryOptions()).toEqual(genome.toFactoryOptions())
      expect(candidate.genomeOptions.outputActivation).toEqual(outputActivation)
      expect(candidate.genomeOptions.inputConfig).toEqual([[0, -1]])
      expect(candidate.genomeOptions.outputConfig).toEqual([
        [-1, 1],
        [0, 1],
        [1, 1],
      ])

      const phenotype = createPhenotype(candidate)
      expect(phenotype.actions).toEqual(referencePhenotype.actions)
      expect(phenotype.outputActivationGroups).toEqual(outputActivation)

      const output = createExecutor(phenotype).forward([0.5])
      expect(output).toHaveLength(referenceOutput.length)
      for (let i = 0; i < output.length; i++) {
        expect(output[i]).toBeCloseTo(referenceOutput[i] as number, 14)
      }
    }
  })
})
