import {
  Activation,
  defaultNEATConfigOptions,
  NodeType,
  type OutputActivationSpec,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import type { CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'
import { defaultBackpropHiddenActivations } from '@neat-evolution/cppn'
import { createTrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import {
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  type DESHyperNEATGenome,
  defaultBackpropDESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
  splitLink,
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
  topologyLinkWeight: number,
  environmentOutputs = 1,
  outputActivation: OutputActivationSpec = Activation.None
): DESHyperNEATGenome => {
  const initConfig = { inputs: 2, outputs: environmentOutputs }
  const options = {
    ...defaultDESHyperNEATGenomeOptions,
    initConfig,
    useBias: true,
    maxInputSubstrateDepth: 1,
    maxOutputSubstrateDepth: 1,
    outputActivation,
    enableBackprop: true,
    cppnLearningRate: 0.0123,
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
  test('backprop defaults use the complete safe CPPN palette and mutable biases', () => {
    expect(defaultBackpropDESHyperNEATGenomeOptions.hiddenActivations).toEqual(
      defaultBackpropHiddenActivations
    )
    expect(defaultBackpropDESHyperNEATGenomeOptions.outputActivations).toEqual(
      defaultBackpropHiddenActivations
    )
    expect(
      defaultBackpropDESHyperNEATGenomeOptions.mutateHiddenBiasProbability
    ).toBeGreaterThan(0)
    expect(
      defaultBackpropDESHyperNEATGenomeOptions.mutateOutputBiasProbability
    ).toBeGreaterThan(0)
    expect(defaultBackpropDESHyperNEATGenomeOptions.useBias).toBe(true)
  })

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

  test('preserves negative-zero topology bias across serialization and clone', () => {
    const genome = createLifecycleGenome(-0, 0.375, 0.5)
    const outputData = genome.toFactoryOptions().outputs[0]
    const clonedOutput = genome.clone().getNodeByKey(topologyOutput)

    expect(outputData).toHaveLength(4)
    expect(Object.is(outputData?.[3], -0)).toBe(true)
    expect(Object.is(clonedOutput?.bias, -0)).toBe(true)
  })

  test('keeps identity-split CPPN link objects and executable edges synchronized', async () => {
    const genome = createLifecycleGenome(-0.75, 0.375, 0.5)
    const cppn = genome.getNodeCPPN(topologyOutput)
    if (cppn == null) throw new Error('Expected a DES node CPPN')
    const from = toNodeKey(NodeType.Input, 3)

    const hidden = await splitLink(
      cppn,
      from,
      cppnOutput,
      7.5,
      -7.5,
      Activation.Square,
      0,
      createRNG('identity-split-sync')
    )

    expect(cppn.links.get(toLinkKey(from, hidden))?.weight).toBe(7.5)
    expect(cppn.connections.getEdge(from, hidden)).toBe(7.5)
    expect(cppn.links.get(toLinkKey(hidden, cppnOutput))?.weight).toBe(-7.5)
    expect(cppn.connections.getEdge(hidden, cppnOutput)).toBe(-7.5)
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

  test('preserves grouped output layout and inference through clone and crossover', () => {
    const groupedOutputActivation = [
      [2, Activation.Softmax],
      [2, Activation.Softmax],
    ] as const
    const genome = createLifecycleGenome(
      -0.75,
      0.375,
      0.5,
      4,
      groupedOutputActivation
    )
    const cloned = genome.clone()
    const crossed = genome.crossover(
      createLifecycleGenome(-0.75, 0.375, 0.5, 4, groupedOutputActivation),
      2,
      1,
      createRNG('grouped-lifecycle')
    )
    const referencePhenotype = createPhenotype(genome)
    const referenceOutput = createTrainableExecutor(referencePhenotype).forward(
      [0.25, 0.5]
    )

    for (const candidate of [cloned, crossed]) {
      expect(candidate.toFactoryOptions()).toEqual(genome.toFactoryOptions())
      expect(candidate.genomeOptions.enableBackprop).toBe(true)
      expect(candidate.genomeOptions.cppnLearningRate).toBe(0.0123)
      const phenotype = createPhenotype(candidate)
      expect(phenotype.actions).toEqual(referencePhenotype.actions)
      expect(phenotype.outputActivationGroups).toEqual(groupedOutputActivation)
      expect(phenotype.coordinateMap?.linkCoords).toEqual(
        referencePhenotype.coordinateMap?.linkCoords
      )
      expect(phenotype.coordinateMap?.nodeCoords).toEqual(
        referencePhenotype.coordinateMap?.nodeCoords
      )
      const candidateOutput = createTrainableExecutor(phenotype).forward([
        0.25, 0.5,
      ])
      expect(Array.from(candidateOutput)).toEqual(Array.from(referenceOutput))
    }
  })

  test('removes a topology link without leaving a dangling substrate path', () => {
    const genome = createLifecycleGenome(-0.75, 0.375, 0.5)

    genome.mutationRemoveLink(createRNG('remove-link'))

    expect(genome.links.size).toBe(0)
    expect(genome.connections.sortTopologically()).toEqual([])
    expect(genome.toFactoryOptions().links).toEqual([])
    const phenotype = createPhenotype(genome)
    expect(phenotype.inputs).toEqual([0, 1])
    expect(phenotype.outputs).toEqual([2])
    expect(phenotype.actions).toEqual([])
    expect(createTrainableExecutor(phenotype).forward([0.25, 0.5])[0]).toBe(0)
  })
})
