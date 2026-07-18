import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  ownedParameterKey,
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

  test('matches standalone classifier genome gradients and inherits the fresh candidate', () => {
    const input0 = toNodeKey(NodeType.Input, 0)
    const input1 = toNodeKey(NodeType.Input, 1)
    const hidden = toNodeKey(NodeType.Hidden, 0)
    const output0 = toNodeKey(NodeType.Output, 0)
    const output1 = toNodeKey(NodeType.Output, 1)
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      {
        ...defaultCPPNGenomeOptions,
        standaloneOutputActivation: [[2, Activation.Softmax]],
      },
      { inputs: 2, outputs: 2 },
      {
        hiddenNodes: [[0, 0.15, Activation.Tanh]],
        outputs: [
          [0, 0.1, Activation.Linear],
          [1, -0.2, Activation.Linear],
        ],
        links: [
          [input0, hidden, 0.4, toLinkKey(input0, hidden)],
          [input1, hidden, -0.3, toLinkKey(input1, hidden)],
          [hidden, output0, 0.2, toLinkKey(hidden, output0)],
          [hidden, output1, -0.5, toLinkKey(hidden, output1)],
        ],
      }
    )
    const source = genome.toFactoryOptions()
    const inputValues = [0.7, -0.25]
    const targetClass = 1
    const executor = createTrainableExecutor(createPhenotype(genome))
    const prediction = executor.forward(inputValues)
    executor.accumulateBackward(
      new Float64Array([0, -1 / (prediction[targetClass] as number)])
    )
    const analytic = executor.getOwnedGradients()
    const owned = executor.getOwnedParameters()
    const analyticByKey = new Map(
      analytic.map((parameter) => [
        ownedParameterKey(parameter.ownerId, parameter.parameterId),
        parameter.value,
      ])
    )
    const ownedKeys = owned.map((parameter) =>
      ownedParameterKey(parameter.ownerId, parameter.parameterId)
    )

    expect(owned).toHaveLength(7)
    expect(new Set(ownedKeys).size).toBe(owned.length)
    expect(new Set(analyticByKey.keys())).toEqual(new Set(ownedKeys))
    expect(
      owned.some(
        ({ parameterId }) =>
          parameterId.kind === 'node-bias' &&
          (parameterId.nodeKey === input0 || parameterId.nodeKey === input1)
      )
    ).toBe(false)

    const epsilon = 1e-6
    const loss = (candidate: typeof genome): number => {
      const outputPrediction = createExecutor(
        createPhenotype(candidate)
      ).forward(inputValues)
      return -Math.log(outputPrediction[targetClass] as number)
    }
    for (const parameter of owned) {
      const setParameter = (candidate: typeof genome, value: number): void => {
        const id = parameter.parameterId
        if (id.kind === 'link-weight') {
          const link = candidate.links.get(
            toLinkKey(id.fromNodeKey, id.toNodeKey)
          )
          if (link == null) throw new Error('Expected CPPN link parameter')
          link.weight = value
          candidate.connections.setEdge(id.fromNodeKey, id.toNodeKey, value)
          return
        }
        if (id.kind === 'node-bias') {
          const node = candidate.getNodeByKey(id.nodeKey)
          if (node == null) throw new Error('Expected CPPN node parameter')
          node.bias = value
          return
        }
        throw new Error('Unexpected standalone CPPN parameter kind')
      }
      const plus = genome.clone()
      const minus = genome.clone()
      setParameter(plus, parameter.value + epsilon)
      setParameter(minus, parameter.value - epsilon)
      const numerical = (loss(plus) - loss(minus)) / (2 * epsilon)
      const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
      expect(analyticByKey.get(key) ?? 0, key).toBeCloseTo(numerical, 5)
    }

    const initialLoss = -Math.log(prediction[targetClass] as number)
    executor.applyGradients(0.05)
    const learnedPrediction = executor.forward(inputValues)
    const learnedLoss = -Math.log(learnedPrediction[targetClass] as number)
    expect(learnedLoss).toBeLessThan(initialLoss)
    expect(executor.hasParameterChanges?.()).toBe(true)

    const candidate = executor.createRedevelopedCandidate()
    expect(candidate.executor.forward(inputValues)).toEqual(learnedPrediction)
    expect(genome.toFactoryOptions()).toEqual(source)
    expect(genome.revision).toBe(0)

    CPPNAlgorithm.applyGenomeUpdate(genome, candidate.update)
    const committedPrediction = createExecutor(createPhenotype(genome)).forward(
      inputValues
    )
    expect(committedPrediction).toEqual(learnedPrediction)

    const inherited = genome.clone()
    expect(inherited.toFactoryOptions()).toEqual(genome.toFactoryOptions())
    expect(
      createExecutor(createPhenotype(inherited)).forward(inputValues)
    ).toEqual(learnedPrediction)
  })

  test('keeps standalone CPPN content unchanged after a zero-rate backward pass', () => {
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
    const before = genome.toFactoryOptions()
    const executor = createTrainableExecutor(createPhenotype(genome))
    const prediction = executor.forward([0.75])

    executor.accumulateBackward(new Float64Array([1]))
    executor.applyGradients(0)

    expect(executor.hasParameterChanges?.()).toBe(false)
    expect(executor.forward([0.75])).toEqual(prediction)
    expect(genome.toFactoryOptions()).toEqual(before)
    expect(genome.revision).toBe(0)
  })
})
