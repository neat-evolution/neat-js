import {
  Activation,
  defaultNEATConfigOptions,
  type InitConfig,
  NodeType,
  nodeTupleToKey,
  PhenotypeActionType,
  toLinkKey,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { beforeEach, describe, expect, test } from 'vitest'
import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultNEATGenomeOptions,
  type NEATGenome,
  type NEATGenomeOptions,
  type NEATState,
} from '../src/index.js'
import { NEATAlgorithm } from '../src/NEATAlgorithm.js'

describe('NEATAlgorithm.applyGenomeUpdate', () => {
  let stateProvider: NEATState
  let genomeOptions: NEATGenomeOptions
  const initConfig: InitConfig = {
    inputs: 2,
    outputs: 1,
  }

  let createGenomeWithLinks: () => Promise<NEATGenome>

  beforeEach(() => {
    genomeOptions = { ...defaultNEATGenomeOptions }
    stateProvider = createState()

    createGenomeWithLinks = async () => {
      const configOptions = {
        ...defaultNEATConfigOptions,
        addNodeProbability: 0,
        addLinkProbability: 1,
        removeLinkProbability: 0,
        removeNodeProbability: 0,
        mutateLinkWeightProbability: 0,
      }
      const genome = createGenome(
        createConfig({ neat: configOptions }),
        stateProvider,
        genomeOptions,
        initConfig
      )
      // Add enough links to connect inputs to output
      await genome.mutationAddLink(createRNG('test'))
      await genome.mutationAddLink(createRNG('test'))
      return genome
    }
  })

  test('applies direct stable-key updates exactly once', async () => {
    const genome = await createGenomeWithLinks()
    const executor = createTrainableExecutor(createPhenotype(genome))
    executor.forward([0.5, -0.25])
    executor.backward(new Float64Array([1]), 0.1)
    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a direct genome update')
    const before = genome.toFactoryOptions()

    expect(structuredClone(update)).toEqual(update)
    NEATAlgorithm.applyGenomeUpdate?.(genome, update)
    expect(genome.revision).toBe(1)
    expect(genome.toFactoryOptions()).not.toEqual(before)

    const committed = genome.toFactoryOptions()
    expect(() => NEATAlgorithm.applyGenomeUpdate?.(genome, update)).toThrow(
      /Stale genome update/
    )
    expect(genome.toFactoryOptions()).toEqual(committed)
  })

  test('exposes direct gradients by stable gene identity', async () => {
    const genome = await createGenomeWithLinks()
    const executor = createTrainableExecutor(createPhenotype(genome))
    executor.forward([0.5, -0.25])
    executor.accumulateBackward(new Float64Array([1]))

    const gradients = executor.getOwnedGradients()
    const ownership = createPhenotype(genome).parameterOwnership
    const trainableParameterCount =
      ownership.kind === 'direct'
        ? (ownership.parameterIds?.filter((parameterId) => parameterId != null)
            .length ?? 0)
        : 0
    expect(gradients).toHaveLength(trainableParameterCount)
    expect(
      gradients.every(({ ownerId }) => ownerId.kind === 'direct-genome')
    ).toBe(true)
    expect(structuredClone(gradients)).toEqual(gradients)
  })

  test('round-trips accumulated link and bias training through the genome', () => {
    const inputNode = nodeTupleToKey([NodeType.Input, 0])
    const outputNode = nodeTupleToKey([NodeType.Output, 0])
    const options: NEATGenomeOptions = {
      ...defaultNEATGenomeOptions,
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
      useBias: true,
    }
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      options,
      { inputs: 1, outputs: 1 },
      {
        hiddenNodes: [],
        links: [[inputNode, outputNode, 0.5, toLinkKey(inputNode, outputNode)]],
      }
    )
    const output = genome.getNodeByKey(outputNode)
    if (output == null) throw new Error('Expected output node')
    output.bias = 0.25

    const phenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(phenotype)
    const originalBias = output.bias

    for (const input of [1, 2]) {
      executor.forward([input])
      executor.backward(new Float64Array([1]), 0.1)
    }

    const parameterActions = executor.getParameterActions()
    const trainedBias = parameterActions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )?.[2]
    expect(trainedBias).toBeCloseTo(originalBias - 0.2, 12)

    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a direct genome update')
    const probe = [0.75]
    const candidate = executor.createRedevelopedCandidate()
    expect(candidate.update).toEqual(update)
    expect(candidate.executor.forward(probe)[0]).toBeCloseTo(
      executor.forward(probe)[0] as number,
      12
    )
    expect(genome.revision).toBe(0)
    expect(executor.getDevelopmentMetrics().fullRedevelopmentCount).toBe(1)

    NEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(output.bias).toBeCloseTo(trainedBias as number, 12)

    const trainedOutput = executor.forward(probe)[0]
    const rebuiltOutput = createTrainableExecutor(
      createPhenotype(genome)
    ).forward(probe)[0]
    expect(rebuiltOutput).toBeCloseTo(trainedOutput as number, 12)
  })

  test('develops but does not train genome biases when useBias is false', () => {
    const inputNode = nodeTupleToKey([NodeType.Input, 0])
    const outputNode = nodeTupleToKey([NodeType.Output, 0])
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      {
        ...defaultNEATGenomeOptions,
        hiddenActivation: Activation.Linear,
        outputActivation: Activation.Linear,
        useBias: false,
      },
      { inputs: 1, outputs: 1 },
      {
        hiddenNodes: [],
        links: [[inputNode, outputNode, 0.5, toLinkKey(inputNode, outputNode)]],
      }
    )
    const output = genome.getNodeByKey(outputNode)
    if (output == null) throw new Error('Expected output node')
    output.bias = 0.25

    const phenotype = createPhenotype(genome)
    const executor = createTrainableExecutor(phenotype)

    expect(executor.forward([1])[0]).toBeCloseTo(0.75, 12)
    executor.backward(new Float64Array([1]), 0.1)

    const parameterActions = executor.getParameterActions()
    const trainedBias = parameterActions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )?.[2]
    expect(trainedBias).toBe(0.25)

    const update = executor.getGenomeUpdate?.()
    if (update == null) throw new Error('Expected a direct genome update')
    expect(
      update.parameters.every(
        ({ parameterId }) => parameterId.kind === 'link-weight'
      )
    ).toBe(true)
    NEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(output.bias).toBe(0.25)
  })

  test('matches genome-level cross-entropy finite differences for weights and biases', () => {
    const inputNode = nodeTupleToKey([NodeType.Input, 0])
    const output0 = nodeTupleToKey([NodeType.Output, 0])
    const output1 = nodeTupleToKey([NodeType.Output, 1])
    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      createState(),
      {
        ...defaultNEATGenomeOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation: [[2, Activation.Softmax]],
        useBias: true,
      },
      { inputs: 1, outputs: 2 },
      {
        hiddenNodes: [],
        links: [
          [inputNode, output0, 0.2, toLinkKey(inputNode, output0)],
          [inputNode, output1, -0.3, toLinkKey(inputNode, output1)],
        ],
      }
    )
    const outputNode0 = genome.getNodeByKey(output0)
    const outputNode1 = genome.getNodeByKey(output1)
    if (outputNode0 == null || outputNode1 == null) {
      throw new Error('Expected both output nodes')
    }
    outputNode0.bias = 0.1
    outputNode1.bias = -0.2

    const input = [0.7]
    const executor = createTrainableExecutor(createPhenotype(genome))
    const prediction = executor.forward(input)
    executor.accumulateBackward(
      new Float64Array([0, -1 / (prediction[1] as number)])
    )
    const analytic = executor.getOwnedGradients()
    const epsilon = 1e-6

    const loss = (candidate: NEATGenome): number => {
      const outputPrediction = createTrainableExecutor(
        createPhenotype(candidate)
      ).forward(input)
      return -Math.log(outputPrediction[1] as number)
    }
    const setParameter = (
      candidate: NEATGenome,
      parameter: (typeof analytic)[number],
      value: number
    ): void => {
      const id = parameter.parameterId
      if (id.kind === 'link-weight') {
        const link = candidate.links.get(
          toLinkKey(id.fromNodeKey, id.toNodeKey)
        )
        if (link == null) throw new Error('Expected finite-difference link')
        link.weight = value
        candidate.connections.setEdge(id.fromNodeKey, id.toNodeKey, value)
        return
      }
      if (id.kind === 'node-bias') {
        const node = candidate.getNodeByKey(id.nodeKey)
        if (node == null) throw new Error('Expected finite-difference node')
        node.bias = value
        return
      }
      throw new Error('Unexpected NEAT parameter kind')
    }

    expect(analytic).toHaveLength(4)
    for (const parameter of analytic) {
      const current = executor
        .getOwnedParameters()
        .find(
          (candidate) =>
            JSON.stringify(candidate.parameterId) ===
            JSON.stringify(parameter.parameterId)
        )
      if (current == null) throw new Error('Expected owned parameter value')
      const plus = genome.clone()
      const minus = genome.clone()
      setParameter(plus, parameter, current.value + epsilon)
      setParameter(minus, parameter, current.value - epsilon)
      const numerical = (loss(plus) - loss(minus)) / (2 * epsilon)
      expect(parameter.value).toBeCloseTo(numerical, 5)
    }

    const initialLoss = -Math.log(prediction[1] as number)
    executor.applyGradients(0.1)
    const learnedLoss = -Math.log(executor.forward(input)[1] as number)
    expect(learnedLoss).toBeLessThan(initialLoss)
  })
})
