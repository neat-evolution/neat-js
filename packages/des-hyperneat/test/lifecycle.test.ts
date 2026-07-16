import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type { CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createState,
  type DESHyperNEATGenome,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.js'

const topologyInput = toNodeKey(NodeType.Input, 0)
const topologyOutput = toNodeKey(NodeType.Output, 0)
const cppnOutput = toNodeKey(NodeType.Output, 0)

const createCPPNFactoryOptions = (
  outputBias: number
): CPPNGenomeFactoryOptions => {
  const cppnInput = toNodeKey(NodeType.Input, 3)
  return {
    hiddenNodes: [],
    outputs: [
      [0, outputBias, Activation.Linear],
      [1, -0.1, Activation.Linear],
    ],
    links: [[cppnInput, cppnOutput, 0.75, toLinkKey(cppnInput, cppnOutput)]],
  }
}

const createLifecycleGenome = (
  topologyBias: number,
  cppnBias: number,
  topologyLinkWeight: number
): DESHyperNEATGenome => {
  const initConfig = { inputs: 2, outputs: 1 }
  const options = {
    ...defaultDESHyperNEATGenomeOptions,
    initConfig,
    useBias: true,
    maxInputSubstrateDepth: 1,
    maxOutputSubstrateDepth: 1,
  }
  const cppn = createCPPNFactoryOptions(cppnBias)

  return createGenome(
    createConfig({
      neat: defaultNEATConfigOptions,
      cppn: defaultNEATConfigOptions,
    }),
    createState(),
    options,
    topologyInitConfig(initConfig, options),
    {
      inputs: [[0, cppn, 1, 0.125]],
      hiddenNodes: [],
      outputs: [[0, cppn, 1, topologyBias]],
      links: [
        [
          topologyInput,
          topologyOutput,
          topologyLinkWeight,
          toLinkKey(topologyInput, topologyOutput),
          cppn,
          1,
        ],
      ],
    }
  )
}

describe('DES-HyperNEAT genome lifecycle', () => {
  test('preserves topology biases, depths, and nested CPPNs through factory serialization and clone', () => {
    const genome = createLifecycleGenome(-0.75, 0.375, 0.5)
    const factoryOptions = genome.toFactoryOptions()
    const roundTripped = createGenome(
      genome.config,
      createState(),
      genome.genomeOptions,
      genome.initConfig,
      factoryOptions
    )
    const cloned = genome.clone()

    expect(roundTripped.toFactoryOptions()).toEqual(factoryOptions)
    expect(cloned.toFactoryOptions()).toEqual(factoryOptions)
  })

  test('crosses equal-shaped topology nodes, links, and nested CPPNs', () => {
    const parentA = createLifecycleGenome(-0.8, -0.6, 0.2)
    const parentB = createLifecycleGenome(0.4, 0.2, 0.6)

    const child = parentA.crossover(parentB, 2, 1, createRNG('lifecycle'))
    const outputNode = child.getNodeByKey(topologyOutput)
    const inputNode = child.getNodeByKey(topologyInput)
    const link = child.links.get(toLinkKey(topologyInput, topologyOutput))
    if (outputNode == null || inputNode == null || link == null) {
      throw new Error('Expected crossed DES topology')
    }

    expect(outputNode.bias).toBeCloseTo(-0.2, 14)
    expect(outputNode.cppn.getBias(cppnOutput)).toBeCloseTo(-0.2, 14)
    expect(inputNode.cppn.getBias(cppnOutput)).toBeCloseTo(-0.2, 14)
    expect(link.weight).toBeCloseTo(0.4, 14)
    expect(link.cppn.getBias(cppnOutput)).toBeCloseTo(-0.2, 14)
  })
})
