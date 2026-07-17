import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultNEATGenomeOptions,
  type NEATGenome,
  type NEATLinkData,
} from '../src/index.js'

const input = toNodeKey(NodeType.Input, 0)
const hidden = toNodeKey(NodeType.Hidden, 0)
const output = toNodeKey(NodeType.Output, 0)

const createLifecycleGenome = (): NEATGenome =>
  createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultNEATGenomeOptions,
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
      useBias: true,
    },
    { inputs: 1, outputs: 1 },
    {
      hiddenNodes: [0],
      links: [
        [input, hidden, 0.5, toLinkKey(input, hidden)],
        [hidden, output, -0.25, toLinkKey(hidden, output)],
      ],
    }
  )

const setBiases = (
  genome: NEATGenome,
  hiddenBias: number,
  outputBias: number
): void => {
  const hiddenNode = genome.getNodeByKey(hidden)
  const outputNode = genome.getNodeByKey(output)
  if (hiddenNode == null || outputNode == null) {
    throw new Error('Expected hidden and output nodes')
  }
  hiddenNode.bias = hiddenBias
  outputNode.bias = outputBias
}

const expectBiases = (
  genome: NEATGenome,
  hiddenBias: number,
  outputBias: number
): void => {
  expect(genome.getNodeByKey(hidden)?.bias).toBeCloseTo(hiddenBias, 14)
  expect(genome.getNodeByKey(output)?.bias).toBeCloseTo(outputBias, 14)
}

const groupedOutputActivation = [
  [2, Activation.Softmax],
  [2, Activation.Softmax],
] as const

const createGroupedLifecycleGenome = (): NEATGenome => {
  const links = Array.from({ length: 4 }, (_, id): NEATLinkData => {
    const outputNode = toNodeKey(NodeType.Output, id)
    return [input, outputNode, 0.25 * (id + 1), toLinkKey(input, outputNode)]
  })
  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultNEATGenomeOptions,
      hiddenActivation: Activation.Linear,
      outputActivation: groupedOutputActivation,
      useBias: true,
    },
    { inputs: 1, outputs: 4 },
    {
      hiddenNodes: [],
      outputs: [
        [0, 0.1],
        [1, -0.2],
        [2, 0.3],
        [3, -0.4],
      ],
      links,
    }
  )
}

const createLinkPruningGenome = (): NEATGenome => {
  const output0 = toNodeKey(NodeType.Output, 0)
  const output1 = toNodeKey(NodeType.Output, 1)
  return createGenome(
    createConfig({ neat: defaultNEATConfigOptions }),
    createState(),
    {
      ...defaultNEATGenomeOptions,
      hiddenActivation: Activation.Linear,
      outputActivation: Activation.Linear,
    },
    { inputs: 1, outputs: 2 },
    {
      hiddenNodes: [],
      links: [
        [input, output0, 0.5, toLinkKey(input, output0)],
        [input, output1, -0.75, toLinkKey(input, output1)],
      ],
    }
  )
}

describe('NEAT genome lifecycle', () => {
  test('preserves and advances inherited parameter revisions', async () => {
    const genome = createLifecycleGenome()
    expect(genome.revision).toBe(0)

    await genome.mutate(createRNG('revision'))
    expect(genome.revision).toBe(1)
    expect(genome.clone().revision).toBe(1)

    const hydrated = createGenome(
      genome.config,
      createState(),
      genome.genomeOptions,
      genome.initConfig,
      genome.toFactoryOptions()
    )
    expect(hydrated.revision).toBe(1)

    genome.commitUpdateRevision(1, 2)
    expect(genome.revision).toBe(2)
    expect(() => genome.commitUpdateRevision(1, 2)).toThrow(/Stale genome/)
    expect(
      genome.crossover(hydrated, 2, 1, createRNG('revision-crossover')).revision
    ).toBe(0)
  })

  test('preserves nonzero node biases through factory serialization and clone', () => {
    const genome = createLifecycleGenome()
    setBiases(genome, 0.375, -0.625)

    const factoryOptions = genome.toFactoryOptions()
    const roundTripped = createGenome(
      genome.config,
      createState(),
      genome.genomeOptions,
      genome.initConfig,
      factoryOptions
    )
    const cloned = genome.clone()

    expectBiases(roundTripped, 0.375, -0.625)
    expectBiases(cloned, 0.375, -0.625)
    expect(createPhenotype(roundTripped).actions).toEqual(
      createPhenotype(genome).actions
    )
    expect(createPhenotype(cloned).actions).toEqual(
      createPhenotype(genome).actions
    )
  })

  test('crosses matching hidden and output biases for equal-shaped parents', () => {
    const parentA = createLifecycleGenome()
    const parentB = createLifecycleGenome()
    setBiases(parentA, 0.2, -0.8)
    setBiases(parentB, 0.6, 0.4)

    const child = parentA.crossover(parentB, 2, 1, createRNG('lifecycle'))

    expectBiases(child, 0.4, -0.2)
  })

  test('preserves grouped output layout and inference through clone and crossover', () => {
    const genome = createGroupedLifecycleGenome()
    const cloned = genome.clone()
    const crossed = genome.crossover(
      createGroupedLifecycleGenome(),
      2,
      1,
      createRNG('grouped-lifecycle')
    )
    const referencePhenotype = createPhenotype(genome)
    const referenceOutput = createTrainableExecutor(referencePhenotype).forward(
      [0.5]
    )

    for (const candidate of [cloned, crossed]) {
      expect(candidate.toFactoryOptions()).toEqual(genome.toFactoryOptions())
      const phenotype = createPhenotype(candidate)
      expect(phenotype.actions).toEqual(referencePhenotype.actions)
      expect(phenotype.outputActivationGroups).toEqual(groupedOutputActivation)
      const candidateOutput = createTrainableExecutor(phenotype).forward([0.5])
      expect(Array.from(candidateOutput)).toEqual(Array.from(referenceOutput))
    }
  })

  test('removes a link from both representations without changing the other output', () => {
    const genome = createLinkPruningGenome()
    const before = createTrainableExecutor(createPhenotype(genome)).forward([2])

    genome.mutationRemoveLink(createRNG('remove-link'))

    expect(genome.links.size).toBe(1)
    expect(
      genome.connections
        .sortTopologically()
        .filter((action) => action.length === 3)
    ).toHaveLength(1)
    const remainingLink = Array.from(genome.links.values())[0]
    if (remainingLink == null) throw new Error('Expected one remaining link')
    const remainingOutput =
      remainingLink.to === toNodeKey(NodeType.Output, 0) ? 0 : 1
    const removedOutput = remainingOutput === 0 ? 1 : 0
    const after = createTrainableExecutor(createPhenotype(genome)).forward([2])

    expect(after[remainingOutput]).toBeCloseTo(
      before[remainingOutput] as number,
      14
    )
    expect(after[removedOutput]).toBe(0)
  })

  test('removes every hidden-node edge while preserving a direct bypass path', () => {
    const genome = createLifecycleGenome()
    genome.insertLink(
      genome.createLink(
        {
          from: input,
          to: output,
          weight: 0.25,
          innovation: toLinkKey(input, output),
        },
        genome.config.link(),
        genome.state.link()
      ),
      true
    )

    genome.mutationRemoveNode(createRNG('remove-node'))

    expect(genome.hiddenNodes.size).toBe(0)
    expect(genome.links.size).toBe(1)
    expect(genome.links.has(toLinkKey(input, output))).toBe(true)
    expect(genome.connections.hasConnection(input, output)).toBe(true)
    const outputValue = createTrainableExecutor(
      createPhenotype(genome)
    ).forward([2])[0]
    expect(outputValue).toBeCloseTo(0.5, 14)
  })
})
