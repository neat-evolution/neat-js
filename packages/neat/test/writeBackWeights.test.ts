import {
  Activation,
  defaultNEATConfigOptions,
  type InitConfig,
  isActionEdge,
  NodeType,
  nodeTupleToKey,
  type PhenotypeAction,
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

describe('NEATAlgorithm.writeBackWeights', () => {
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
    expect(gradients).toHaveLength(createPhenotype(genome).actions.length)
    expect(
      gradients.every(({ ownerId }) => ownerId.kind === 'direct-genome')
    ).toBe(true)
    expect(structuredClone(gradients)).toEqual(gradients)
  })

  test('updates link weights in the genome', async () => {
    const genome = await createGenomeWithLinks()
    const phenotype = createPhenotype(genome)

    // Build updatedActions: copy phenotype actions but change weights for Link actions
    const trainedWeight = 99.5
    const updatedActions: PhenotypeAction[] = phenotype.actions.map(
      (action) => {
        if (action[0] === PhenotypeActionType.Link) {
          return [PhenotypeActionType.Link, action[1], action[2], trainedWeight]
        }
        return action
      }
    )

    NEATAlgorithm.writeBackWeights(genome, { actions: updatedActions })

    // All links in the genome should now have the trained weight
    for (const link of genome.links.values()) {
      expect(link.weight).toBe(trainedWeight)
    }
  })

  test('updates connection graph edges', async () => {
    const genome = await createGenomeWithLinks()
    const phenotype = createPhenotype(genome)

    const trainedWeight = 42.0
    const updatedActions: PhenotypeAction[] = phenotype.actions.map(
      (action) => {
        if (action[0] === PhenotypeActionType.Link) {
          return [PhenotypeActionType.Link, action[1], action[2], trainedWeight]
        }
        return action
      }
    )

    NEATAlgorithm.writeBackWeights(genome, { actions: updatedActions })

    // All edges in the connections graph should reflect the trained weight
    const order = genome.connections.sortTopologically()
    for (const action of order) {
      if (isActionEdge(action)) {
        const [from, to, edge] = action
        expect(edge).toBe(trainedWeight)
        // Also verify via getEdge
        expect(genome.connections.getEdge(from, to)).toBe(trainedWeight)
      }
    }
  })

  test('ignores Activation actions (non-Link entries)', async () => {
    const genome = await createGenomeWithLinks()
    const phenotype = createPhenotype(genome)

    // Record original weights before calling writeBackWeights
    const originalWeights = new Map<string, number>()
    for (const [key, link] of genome.links.entries()) {
      originalWeights.set(String(key), link.weight)
    }

    // Build updatedActions where all actions are Activation type (no Link actions)
    // This simulates a case where no Link updates are present
    const updatedActions: PhenotypeAction[] = phenotype.actions.map(
      (action) => {
        // Replace every Link action with an Activation action (wrong type)
        if (action[0] === PhenotypeActionType.Link) {
          return [
            PhenotypeActionType.Activation,
            action[1],
            0,
            genomeOptions.hiddenActivation,
          ]
        }
        return action
      }
    )

    NEATAlgorithm.writeBackWeights(genome, { actions: updatedActions })

    // Weights should be unchanged since no Link actions were provided
    for (const [key, link] of genome.links.entries()) {
      expect(link.weight).toBe(originalWeights.get(String(key)))
    }
  })

  test('handles empty updatedActions gracefully', async () => {
    const genome = await createGenomeWithLinks()

    // Record original weights
    const originalWeights = new Map<string, number>()
    for (const [key, link] of genome.links.entries()) {
      originalWeights.set(String(key), link.weight)
    }

    // Pass empty array — should not throw and should leave weights unchanged
    expect(() => {
      NEATAlgorithm.writeBackWeights(genome, { actions: [] })
    }).not.toThrow()

    for (const [key, link] of genome.links.entries()) {
      expect(link.weight).toBe(originalWeights.get(String(key)))
    }
  })

  test('writes back weights using explicit factory options genome', () => {
    const inputNode0 = nodeTupleToKey([NodeType.Input, 0])
    const inputNode1 = nodeTupleToKey([NodeType.Input, 1])
    const outputNode = nodeTupleToKey([NodeType.Output, 0])

    const weight0 = 0.5
    const weight1 = -0.3

    const genome = createGenome(
      createConfig({ neat: defaultNEATConfigOptions }),
      stateProvider,
      genomeOptions,
      initConfig,
      {
        hiddenNodes: [],
        links: [
          [inputNode0, outputNode, weight0, toLinkKey(inputNode0, outputNode)],
          [inputNode1, outputNode, weight1, toLinkKey(inputNode1, outputNode)],
        ],
      }
    )

    expect(genome.links.size).toBe(2)

    const phenotype = createPhenotype(genome)

    const newWeight0 = 7.7
    const newWeight1 = -2.2
    let linkActionCount = 0
    const updatedActions: PhenotypeAction[] = phenotype.actions.map(
      (action) => {
        if (action[0] === PhenotypeActionType.Link) {
          const newWeight = linkActionCount === 0 ? newWeight0 : newWeight1
          linkActionCount++
          return [PhenotypeActionType.Link, action[1], action[2], newWeight]
        }
        return action
      }
    )

    NEATAlgorithm.writeBackWeights(genome, { actions: updatedActions })

    // Verify all link weights were updated to one of the new weights
    const updatedWeights = Array.from(genome.links.values()).map(
      (link) => link.weight
    )
    expect(updatedWeights).toContain(newWeight0)
    expect(updatedWeights).toContain(newWeight1)
    expect(updatedWeights).not.toContain(weight0)
    expect(updatedWeights).not.toContain(weight1)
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

    const payload = executor.getUpdatedActions()
    const trainedBias = payload.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )?.[2]
    expect(trainedBias).toBeCloseTo(originalBias - 0.2, 12)

    NEATAlgorithm.writeBackWeights(genome, payload)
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

    const payload = executor.getUpdatedActions()
    const trainedBias = payload.actions.find(
      (action) =>
        action[0] === PhenotypeActionType.Activation &&
        action[1] === phenotype.outputs[0]
    )?.[2]
    expect(trainedBias).toBe(0.25)

    NEATAlgorithm.writeBackWeights(genome, payload)
    expect(output.bias).toBe(0.25)
  })
})
