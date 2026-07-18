import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  PhenotypeActionType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import {
  createExecutor,
  createTrainableExecutor,
} from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import {
  CPPNAlgorithm,
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultCPPNGenomeOptions,
} from '../src/index.js'

import { type TestCase, testCases } from './fixtures/cppn_phenotype/index.js'

const inputs = [
  [983040, -458752, 983040, -327680],
  [-851968, -196608, 851968, 983040],
  [851968, 327680, 983040, -983040],
  [-851968, -851968, -851968, 458752],
  [-851968, -983040, -983040, -196608],
  [983040, -720896, -851968, -589824],
  [851968, 196608, -983040, -720896],
  [-983040, 458752, -983040, 983040],
  [983040, 458752, -983040, 720896],
  [-983040, -458752, 983040, 851968],
  [-851968, -458752, 983040, -851968],
  [851968, -65536, 983040, 196608],
  [-983040, 196608, 851968, -983040],
  [983040, 720896, -983040, -589824],
  [-851968, 720896, 851968, -327680],
  [851968, 720896, 983040, 327680],
  [983040, 589824, 851968, -851968],
  [-851968, -65536, -851968, 983040],
  [-851968, 589824, -851968, 851968],
  [-983040, 851968, -851968, 65536],
  [851968, 589824, -983040, 327680],
  [983040, -589824, -851968, 196608],
  [-983040, -327680, -851968, -720896],
  [-983040, -851968, -851968, -327680],
  [-983040, 589824, 851968, 65536],
  [851968, 458752, 983040, 65536],
  [983040, -196608, 851968, -720896],
  [-983040, 65536, 983040, 983040],
  [851968, -589824, 983040, -65536],
  [851968, 851968, 851968, -458752],
  [-851968, 327680, -983040, -65536],
  [-983040, -983040, 851968, -196608],
]

describe('createPhenotype', () => {
  test.each([
    ...testCases.entries(),
  ])('should export the same factoryOptions for test case #%d', (_index, testCase: TestCase) => {
    const { genome, factoryOptions } = testCase
    const result = genome.toFactoryOptions()
    expect(result).toEqual(factoryOptions)
  })

  test.each([
    ...testCases.entries(),
  ])('should return the same outputs for test case #%d', (_index, testCase: TestCase) => {
    const { genome, phenotype } = testCase
    const executorA = createExecutor(createPhenotype(genome))
    const executorB = createExecutor(phenotype)
    for (const input of inputs) {
      const result = executorA.forward(input) as [number, number]
      const expected = executorB.forward(input) as [number, number]
      expect(result[0]).toBeCloseTo(expected[0], 5)
      expect(result[1]).toBeCloseTo(expected[1], 5)
    }
  })

  test.each([
    ...testCases.entries(),
  ])('should create a phenotype for test case #%d', (_index, testCase: TestCase) => {
    const { genome, phenotype } = testCase
    const result = createPhenotype(genome)
    expect(result.length).toEqual(phenotype.length)
    expect(result.inputs).toEqual(phenotype.inputs)
    expect(result.outputs).toEqual(phenotype.outputs)
    expect(result.actions.length).toEqual(phenotype.actions.length)
  })

  test('pads sparse output IDs through the highest output index', () => {
    const input = toNodeKey(NodeType.Input, 0)
    const output0 = toNodeKey(NodeType.Output, 0)
    const output2 = toNodeKey(NodeType.Output, 2)
    const options = { ...defaultCPPNGenomeOptions, padMissingOutputs: true }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 1, outputs: 3 },
      {
        hiddenNodes: [],
        outputs: [
          [0, 0, Activation.Linear],
          [2, 0, Activation.Linear],
        ],
        links: [
          [input, output0, 1, toLinkKey(input, output0)],
          [input, output2, 2, toLinkKey(input, output2)],
        ],
      }
    )

    const phenotype = createPhenotype(genome)
    expect(phenotype.length).toBe(4)
    expect(phenotype.outputs).toEqual([1, 2, 3])
    expect(Array.from(createExecutor(phenotype).forward([3]))).toEqual([
      3, 0, 6,
    ])
  })

  test('applies an explicit grouped output schema for standalone policies', () => {
    const input = toNodeKey(NodeType.Input, 0)
    const outputs = [0, 1, 2].map((id) => toNodeKey(NodeType.Output, id))
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      {
        ...defaultCPPNGenomeOptions,
        standaloneOutputActivation: [
          [2, Activation.Softmax],
          [1, Activation.Linear],
        ],
      },
      { inputs: 1, outputs: 3 },
      {
        hiddenNodes: [],
        outputs: [
          [0, 1, Activation.Sigmoid],
          [1, 2, Activation.Sigmoid],
          [2, 3, Activation.Sigmoid],
        ],
        links: outputs.map(
          (output) => [input, output, 0, toLinkKey(input, output)] as const
        ),
      }
    )

    const phenotype = createPhenotype(genome)
    expect(phenotype.outputActivationGroups).toEqual([
      [2, Activation.Softmax],
      [1, Activation.Linear],
    ])
    const output = createExecutor(phenotype).forward([0])
    expect(output[0]).toBeCloseTo(0.2689414214, 9)
    expect(output[1]).toBeCloseTo(0.7310585786, 9)
    expect(output[2]).toBe(3)
  })

  test('round-trips accumulated CPPN bias training through writeback', () => {
    const input = toNodeKey(NodeType.Input, 0)
    const output = toNodeKey(NodeType.Output, 0)
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      { ...defaultCPPNGenomeOptions },
      { inputs: 1, outputs: 1 },
      {
        hiddenNodes: [],
        outputs: [[0, 0.3, Activation.Linear]],
        links: [[input, output, 0.5, toLinkKey(input, output)]],
      }
    )
    const phenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(phenotype)
    const inputActionIndex = phenotype.actions.findIndex(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.inputs[0]
    )
    expect(phenotype.parameterOwnership.kind).toBe('direct')
    if (phenotype.parameterOwnership.kind !== 'direct') {
      throw new Error('Expected direct CPPN parameter ownership')
    }
    expect(
      phenotype.parameterOwnership.parameterIds?.[inputActionIndex]
    ).toBeUndefined()

    for (const value of [1, 2]) {
      executor.forward([value])
      executor.backward(new Float64Array([1]), 0.1)
    }

    const parameterActions = executor.getParameterActions()
    const trainedBias = parameterActions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )?.[2]
    expect(trainedBias).toBeCloseTo(0.1, 12)

    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a CPPN genome update')
    expect(
      update.parameters.some(
        ({ parameterId }) =>
          parameterId.kind === 'node-bias' && parameterId.nodeKey === input
      )
    ).toBe(false)
    CPPNAlgorithm.applyGenomeUpdate(genome, update)
    expect(genome.getBias(output)).toBeCloseTo(trainedBias as number, 12)

    const probe = [0.75]
    expect(
      createExecutor(createPhenotype(genome)).forward(probe)[0]
    ).toBeCloseTo(executor.forward(probe)[0] as number, 12)
  })
})
