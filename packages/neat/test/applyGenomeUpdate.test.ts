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
    NEATAlgorithm.applyGenomeUpdate(genome, update)
    expect(output.bias).toBeCloseTo(trainedBias as number, 12)

    const probe = [0.75]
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
})
