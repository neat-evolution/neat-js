import {
  Activation,
  defaultNEATConfigOptions,
  isPhenotypeActivationAction,
} from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultESHyperNEATGenomeOptions,
} from '../src/index.ts'
import { testCases } from './fixtures/find_connections/index.ts'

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
    },
    { inputs: 4, outputs: 2 },
    fixture.factoryOptions
  )
}

describe('ES-HyperNEAT genome lifecycle', () => {
  test('reads the inputs as they are', () => {
    const genome = createLifecycleGenome()
    genome.genomeOptions.hiddenActivation = Activation.Sigmoid
    const { actions, inputs } = createPhenotype(genome)

    for (const action of actions.filter(isPhenotypeActivationAction)) {
      const isInput = inputs.includes(action[1])
      if (isInput) expect(action.slice(2)).toEqual([0, Activation.None])
      else expect(action[3]).not.toBe(Activation.None)
    }
  })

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
    const referenceOutput = createExecutor(referencePhenotype).forward([0.5])

    for (const candidate of [cloned, crossed]) {
      expect(candidate.toFactoryOptions()).toEqual(genome.toFactoryOptions())
      expect(candidate.genomeOptions.outputActivation).toEqual(outputActivation)
      expect(candidate.genomeOptions.iterationLevel).toBe(
        defaultESHyperNEATGenomeOptions.iterationLevel
      )
      expect(candidate.genomeOptions.maxSearchDepth).toBe(
        defaultESHyperNEATGenomeOptions.maxSearchDepth
      )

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
