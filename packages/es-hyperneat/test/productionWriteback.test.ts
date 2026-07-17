import {
  Activation,
  defaultNEATConfigOptions,
  ownedParameterKey,
  PhenotypeActionType,
} from '@neat-evolution/core'
import {
  createExecutor,
  createTrainableExecutor,
} from '@neat-evolution/executor'
import { describe, expect, test, vi } from 'vitest'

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
  test('rejects trainable construction without indirect ownership metadata', () => {
    const candidate = createBackpropCandidate()
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      { ...candidate.genome.genomeOptions, enableBackprop: false },
      { inputs: 4, outputs: 2 },
      candidate.genome.toFactoryOptions()
    )

    expect(() => createTrainableExecutor(createPhenotype(genome))).toThrow(
      /inference-only.*ownership/i
    )
    expect(genome.toFactoryOptions()).toEqual(
      candidate.genome.toFactoryOptions()
    )
  })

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

  test('returns an identity CPPN update before any backward call', () => {
    const { genome, phenotype } = createBackpropCandidate()
    const update = createTrainableExecutor(phenotype).getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')

    const before = genome.toFactoryOptions()
    const beforeCPPN = phenotype.coordinateMap?.cppnPhenotype?.actions
    ESHyperNEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(genome.revision).toBe(1)
    expect(
      createPhenotype(genome).coordinateMap?.cppnPhenotype?.actions
    ).toEqual(beforeCPPN)
    expect({ ...genome.toFactoryOptions(), revision: undefined }).toEqual({
      ...before,
      revision: undefined,
    })
  })

  test('trains through the production substrate and writes back CPPN actions', () => {
    const { genome, phenotype } = createBackpropCandidate()
    const originalCPPN = phenotype.coordinateMap?.cppnPhenotype
    if (originalCPPN == null) throw new Error('Expected CPPN metadata')
    const executor = createTrainableExecutor(phenotype)
    const originalUpdate = executor.getGenomeUpdate?.()

    executor.forward([0.5])
    executor.backward(new Float64Array([1]), 0.1)
    const trainedOutput = executor.forward([0.5])[0] as number
    const update = executor.getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')

    expect(originalCPPN.parameterOwnership.kind).toBe('direct')
    const trainableParameterCount =
      originalCPPN.parameterOwnership.kind === 'direct'
        ? (originalCPPN.parameterOwnership.parameterIds?.filter(
            (parameterId) => parameterId != null
          ).length ?? originalCPPN.actions.length)
        : 0
    expect(update.parameters).toHaveLength(trainableParameterCount)
    expect(update.parameters).not.toEqual(originalUpdate?.parameters)

    ESHyperNEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(genome.revision).toBe(1)
    const rebuiltPhenotype = createPhenotype(genome)
    const rebuiltOutput = createTrainableExecutor(rebuiltPhenotype).forward([
      0.5,
    ])[0] as number
    const rebuiltUpdate =
      createTrainableExecutor(rebuiltPhenotype).getGenomeUpdate?.()
    expect(rebuiltUpdate?.parameters).toEqual(update.parameters)
    expect(rebuiltPhenotype.actions).toHaveLength(phenotype.actions.length)
    expect(rebuiltOutput).toBeCloseTo(trainedOutput, 12)
  })

  test('matches complete loss-to-root-CPPN finite differences', () => {
    const { genome } = createBackpropCandidate()
    genome.genomeOptions.cppnLearningRate = 0
    const phenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(phenotype)
    const input = [0.5]
    executor.forward(input)
    executor.accumulateBackward(new Float64Array([1]))

    const update = executor.getGenomeUpdate?.()
    if (update == null)
      throw new Error('Expected an ES-HyperNEAT genome update')
    const analytic = new Map(
      executor
        .getOwnedGradients()
        .map(({ ownerId, parameterId, value }) => [
          ownedParameterKey(ownerId, parameterId),
          value,
        ])
    )
    const epsilon = 1e-6

    for (let index = 0; index < update.parameters.length; index++) {
      const parameter = update.parameters[index]
      if (parameter == null) throw new Error('Expected a CPPN parameter')
      const evaluate = (delta: number): number => {
        const candidate = genome.clone()
        ESHyperNEATAlgorithm.applyGenomeUpdate(candidate, {
          ...update,
          parameters: update.parameters.map((value, candidateIndex) =>
            candidateIndex === index
              ? { ...value, value: value.value + delta }
              : value
          ),
        })
        return createTrainableExecutor(createPhenotype(candidate)).forward(
          input
        )[0] as number
      }
      const numerical = (evaluate(epsilon) - evaluate(-epsilon)) / (2 * epsilon)
      const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
      expect(analytic.get(key) ?? 0, key).toBeCloseTo(numerical, 4)
    }
  })

  test('backtracks an ES proposal that crosses a discovery boundary', () => {
    let verifiedBoundaryBacktrack = false

    for (const { factoryOptions } of testCases) {
      for (const learningRate of [1, 10, 100, 1000]) {
        const genome = createGenome(
          createConfig({ neat: defaultNEATConfigOptions }),
          createState(),
          {
            ...defaultESHyperNEATGenomeOptions,
            initConfig: { inputs: 1, outputs: 1 },
            hiddenActivation: Activation.Linear,
            outputActivation: Activation.Linear,
            enableBackprop: true,
            cppnLearningRate: 1,
          },
          { inputs: 4, outputs: 2 },
          factoryOptions
        )
        const phenotype = createPhenotype(genome)
        if (phenotype.actions.length === 0 || phenotype.outputs.length === 0) {
          continue
        }
        const executor = createTrainableExecutor(phenotype)
        const genomeBefore = genome.toFactoryOptions()
        const clone = vi.spyOn(genome, 'clone')

        executor.forward([0.5])
        executor.backward(new Float64Array([1]), learningRate)
        if (clone.mock.calls.length <= 1) continue

        const update = executor.getGenomeUpdate?.()
        if (update == null) {
          throw new Error('Expected an ES-HyperNEAT genome update')
        }
        const trainedOutput = executor.forward([0.5])
        expect(genome.toFactoryOptions()).toEqual(genomeBefore)
        ESHyperNEATAlgorithm.applyGenomeUpdate(genome, update)
        const rebuilt = createTrainableExecutor(createPhenotype(genome))
        expect(rebuilt.forward([0.5])).toEqual(trainedOutput)
        expect(rebuilt.getParameterActions()).toEqual(
          executor.getParameterActions()
        )
        verifiedBoundaryBacktrack = true
        break
      }
      if (verifiedBoundaryBacktrack) break
    }

    expect(verifiedBoundaryBacktrack).toBe(true)
  })
})
