import {
  Activation,
  defaultNEATConfigOptions,
  PhenotypeActionType,
} from '@neat-evolution/core'
import {
  createExecutor,
  createTrainableExecutor,
} from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultESHyperNEATGenomeOptions,
  ESHyperNEATAlgorithm,
} from '../src/index.js'
import { testCases } from './fixtures/find_connections/index.js'

const createBackpropCandidate = () => {
  for (const { factoryOptions } of testCases) {
    const options = {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 1 },
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
      enableBackprop: true,
      cppnLearningRate: 0.1,
    }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 4, outputs: 2 },
      factoryOptions
    )
    const phenotype = createPhenotype(genome)
    const cppnPhenotype = phenotype.coordinateMap?.cppnPhenotype
    const inputActivation = phenotype.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.inputs[0]
    )
    if (cppnPhenotype != null && inputActivation != null) {
      const rawInputBias = createExecutor(cppnPhenotype).forward([
        0, 0, 0, -1,
      ])[1] as number
      if (Math.abs(rawInputBias) > 1e-8) {
        return { genome, phenotype, inputActivation, rawInputBias }
      }
    }
  }
  throw new Error('Expected an ES-HyperNEAT fixture with a nonzero bias output')
}

describe('ES-HyperNEAT production writeback', () => {
  test('preserves adjacent output activation group boundaries', () => {
    const fixture = testCases[0]
    if (fixture == null) throw new Error('Expected an ES-HyperNEAT fixture')
    const outputActivation = [
      [2, Activation.Softmax],
      [2, Activation.Softmax],
      [3, Activation.Softmax],
      [1, Activation.Linear],
    ] as const
    const options = {
      ...defaultESHyperNEATGenomeOptions,
      initConfig: { inputs: 1, outputs: 8 },
      outputActivation,
    }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 4, outputs: 2 },
      fixture.factoryOptions
    )

    expect(createPhenotype(genome).outputActivationGroups).toEqual(
      outputActivation
    )
  })

  test('does not apply the CPPN bias output to external input nodes', () => {
    const { inputActivation, rawInputBias } = createBackpropCandidate()

    expect(Math.abs(rawInputBias)).toBeGreaterThan(1e-8)
    expect(inputActivation[2]).toBe(0)
  })

  test('returns an identity CPPN payload before any backward call', () => {
    const { genome, phenotype } = createBackpropCandidate()
    const payload = createTrainableExecutor(phenotype).getUpdatedActions()

    expect(payload.actions).toEqual(
      phenotype.coordinateMap?.cppnPhenotype?.actions
    )
    expect(payload.actions).not.toEqual(phenotype.actions)

    const before = genome.toFactoryOptions()
    ESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    expect(genome.toFactoryOptions()).toEqual(before)
  })

  test('trains through the production substrate and writes back CPPN actions', () => {
    const { genome, phenotype } = createBackpropCandidate()
    const originalCPPN = phenotype.coordinateMap?.cppnPhenotype
    if (originalCPPN == null) throw new Error('Expected CPPN metadata')
    const executor = createTrainableExecutor(phenotype)

    executor.forward([0.5])
    executor.backward(new Float64Array([1]), 0.1)
    const trainedOutput = executor.forward([0.5])[0] as number
    const payload = executor.getUpdatedActions()

    expect(payload.actions).toHaveLength(originalCPPN.actions.length)
    expect(payload.actions).not.toEqual(originalCPPN.actions)

    ESHyperNEATAlgorithm.writeBackWeights(genome, payload)
    const rebuiltPhenotype = createPhenotype(genome)
    const rebuiltCPPN = rebuiltPhenotype.coordinateMap?.cppnPhenotype
    const rebuiltOutput = createTrainableExecutor(rebuiltPhenotype).forward([
      0.5,
    ])[0] as number
    expect(rebuiltCPPN?.actions).toEqual(payload.actions)
    expect(rebuiltPhenotype.actions).toHaveLength(phenotype.actions.length)
    expect(rebuiltOutput).toBeCloseTo(trainedOutput, 12)
  })
})
