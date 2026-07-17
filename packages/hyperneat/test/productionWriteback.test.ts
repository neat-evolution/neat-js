import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  ownedParameterKey,
  PhenotypeActionType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { describe, expect, test, vi } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultHyperNEATGenomeOptions,
  HyperNEATAlgorithm,
} from '../src/index.js'

const createBackpropGenome = () => {
  const input3 = toNodeKey(NodeType.Input, 3)
  const weightOutput = toNodeKey(NodeType.Output, 0)
  const biasOutput = toNodeKey(NodeType.Output, 1)
  const options = {
    ...defaultHyperNEATGenomeOptions,
    initConfig: { inputs: 1, outputs: 1 },
    inputConfig: [[0, -1]] as [number, number][],
    outputConfig: [[0, 1]] as [number, number][],
    hiddenLayerSizes: [],
    hiddenLayers: [],
    hiddenActivation: Activation.Linear,
    outputActivation: Activation.Linear,
    weightThreshold: 0.1,
    enableBackprop: true,
    cppnLearningRate: 0.1,
  }

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    options,
    { inputs: 4, outputs: 2 },
    {
      hiddenNodes: [],
      outputs: [
        [0, 0.5, Activation.Linear],
        [1, 0.25, Activation.Linear],
      ],
      links: [
        [input3, weightOutput, 0, toLinkKey(input3, weightOutput)],
        [input3, biasOutput, 0, toLinkKey(input3, biasOutput)],
      ],
    }
  )
}

const createSynchronizationGenome = (cppnLearningRate = 0.1) => {
  const input0 = toNodeKey(NodeType.Input, 0)
  const weightOutput = toNodeKey(NodeType.Output, 0)
  const biasOutput = toNodeKey(NodeType.Output, 1)
  const options = {
    ...defaultHyperNEATGenomeOptions,
    initConfig: { inputs: 2, outputs: 1 },
    inputConfig: [
      [-1, -1],
      [1, -1],
    ] as [number, number][],
    outputConfig: [[0, 1]] as [number, number][],
    hiddenLayerSizes: [],
    hiddenLayers: [],
    hiddenActivation: Activation.Linear,
    outputActivation: Activation.Linear,
    weightThreshold: 0.1,
    enableBackprop: true,
    cppnLearningRate,
  }

  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    options,
    { inputs: 4, outputs: 2 },
    {
      hiddenNodes: [],
      outputs: [
        [0, 0.5, Activation.Linear],
        [1, 0, Activation.Linear],
      ],
      links: [
        [input0, weightOutput, 0.1, toLinkKey(input0, weightOutput)],
        [input0, biasOutput, 0, toLinkKey(input0, biasOutput)],
      ],
    }
  )
}

describe('HyperNEAT production writeback', () => {
  test('rejects trainable construction without indirect ownership metadata', () => {
    const source = createBackpropGenome()
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      { ...source.genomeOptions, enableBackprop: false },
      { inputs: 4, outputs: 2 },
      source.toFactoryOptions()
    )

    expect(() => createTrainableExecutor(createPhenotype(genome))).toThrow(
      /inference-only.*ownership/i
    )
    expect(genome.toFactoryOptions()).toEqual(source.toFactoryOptions())
  })

  test('preserves and executes adjacent output activation groups', () => {
    const outputActivation = [
      [2, Activation.Softmax],
      [2, Activation.Softmax],
      [3, Activation.Softmax],
      [1, Activation.Linear],
    ] as const
    const baseGenome = createBackpropGenome()
    const options = {
      ...baseGenome.genomeOptions,
      initConfig: { inputs: 1, outputs: 8 },
      outputConfig: Array.from(
        { length: 8 },
        (_, index) => [index - 3.5, 1] as [number, number]
      ),
      outputActivation,
    }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 4, outputs: 2 },
      baseGenome.toFactoryOptions()
    )
    const phenotype = createPhenotype(genome)
    const output = createTrainableExecutor(phenotype).forward([0])

    expect(phenotype.outputActivationGroups).toEqual(outputActivation)
    expect((output[0] as number) + (output[1] as number)).toBeCloseTo(1, 12)
    expect((output[2] as number) + (output[3] as number)).toBeCloseTo(1, 12)
    expect(
      (output[4] as number) + (output[5] as number) + (output[6] as number)
    ).toBeCloseTo(1, 12)
  })

  test('uses the CPPN bias output when developing substrate nodes', () => {
    const phenotype = createPhenotype(createBackpropGenome())
    const outputActivation = phenotype.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )

    expect(outputActivation?.[2]).toBeCloseTo(0.25, 12)
    expect(createTrainableExecutor(phenotype).forward([0])[0]).toBeCloseTo(
      0.25,
      12
    )
  })

  test('returns an identity CPPN update before any backward call', () => {
    const genome = createBackpropGenome()
    const phenotype = createPhenotype(genome)
    const update = createTrainableExecutor(phenotype).getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a HyperNEAT genome update')

    const before = genome.toFactoryOptions()
    const beforeCPPN = phenotype.coordinateMap?.cppnPhenotype?.actions
    HyperNEATAlgorithm.applyGenomeUpdate(genome, update)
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
    const genome = createBackpropGenome()
    const phenotype = createPhenotype(genome)
    const originalCPPN = phenotype.coordinateMap?.cppnPhenotype
    if (originalCPPN == null) throw new Error('Expected CPPN metadata')
    const executor = createTrainableExecutor(phenotype)
    const originalUpdate = executor.getGenomeUpdate?.()

    executor.forward([1])
    executor.backward(new Float64Array([1]), 0.1)
    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a HyperNEAT genome update')

    expect(originalCPPN.parameterOwnership.kind).toBe('direct')
    const trainableParameterCount =
      originalCPPN.parameterOwnership.kind === 'direct'
        ? (originalCPPN.parameterOwnership.parameterIds?.filter(
            (parameterId) => parameterId != null
          ).length ?? originalCPPN.actions.length)
        : 0
    expect(update.parameters).toHaveLength(trainableParameterCount)
    expect(update.parameters).not.toEqual(originalUpdate?.parameters)
    expect(
      update.parameters.every(({ ownerId }) => ownerId.kind === 'root-cppn')
    ).toBe(true)

    HyperNEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(genome.revision).toBe(1)
    const rebuiltUpdate = createTrainableExecutor(
      createPhenotype(genome)
    ).getGenomeUpdate?.()
    expect(rebuiltUpdate?.parameters).toEqual(update.parameters)
  })

  test('matches complete loss-to-root-CPPN finite differences', () => {
    const genome = createBackpropGenome()
    genome.genomeOptions.cppnLearningRate = 0
    const executor = createTrainableExecutor(createPhenotype(genome))
    const input = [0.75]
    executor.forward(input)
    executor.accumulateBackward(new Float64Array([1]))

    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a HyperNEAT genome update')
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
        HyperNEATAlgorithm.applyGenomeUpdate(candidate, {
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
      expect(analytic.get(key) ?? 0, key).toBeCloseTo(numerical, 5)
    }
  })

  test('synchronizes the live substrate from the CPPN before rebuilding', () => {
    const genome = createSynchronizationGenome()
    const phenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(phenotype)
    const probe = [1, 0]

    executor.forward(probe)
    executor.backward(new Float64Array([1]), 0.1)
    const trainedOutput = executor.forward(probe)[0] as number

    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a HyperNEAT genome update')
    HyperNEATAlgorithm.applyGenomeUpdate?.(genome, update)
    const rebuiltOutput = createTrainableExecutor(
      createPhenotype(genome)
    ).forward(probe)[0] as number

    expect(rebuiltOutput).toBeCloseTo(trainedOutput, 12)
  })

  test('defers full genome cloning and rebuilding until final writeback', () => {
    const genome = createSynchronizationGenome()
    const clone = vi.spyOn(genome, 'clone')
    const executor = createTrainableExecutor(createPhenotype(genome))

    for (let step = 0; step < 3; step++) {
      executor.forward([1, 0])
      executor.backward(new Float64Array([1]), 0.1)
    }
    expect(clone).not.toHaveBeenCalled()

    expect(executor.getGenomeUpdate?.()).toBeDefined()
    expect(clone).toHaveBeenCalledTimes(1)
  })

  test('backtracks a CPPN update that would cross an expression boundary', () => {
    const genome = createSynchronizationGenome(0.525)
    const executor = createTrainableExecutor(createPhenotype(genome))
    const genomeBefore = genome.toFactoryOptions()
    const updateBefore = executor.getGenomeUpdate?.()
    const outputBefore = executor.forward([1, 0])

    executor.backward(new Float64Array([1]), 0.1)

    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a HyperNEAT genome update')
    expect(update).not.toEqual(updateBefore)
    expect(executor.forward([1, 0])).not.toEqual(outputBefore)
    expect(genome.toFactoryOptions()).toEqual(genomeBefore)
    HyperNEATAlgorithm.applyGenomeUpdate?.(genome, update)
    const rebuilt = createTrainableExecutor(createPhenotype(genome))
    expect(rebuilt.forward([1, 0])).toEqual(executor.forward([1, 0]))
    expect(rebuilt.getParameterActions()).toEqual(
      executor.getParameterActions()
    )
  })
})
