import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultNEATGenomeOptions,
  type NEATGenome,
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

describe('NEAT genome lifecycle', () => {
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
})
