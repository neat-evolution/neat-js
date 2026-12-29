import {
  Activation,
  isPhenotypeLinkAction,
  NodeType,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  CPPN_LEO_OUTPUT,
  CPPNOutput,
  cppnInitConfig,
  createConfig,
  createCPPNInitConfig,
  createGenome,
  createPhenotype,
  createState,
  defaultDESHyperNEATGenomeOptions,
  topologyInitConfig,
} from '../src/index.ts'

const input = (id: number) => toNodeKey(NodeType.Input, id)
const output = (id: number) => toNodeKey(NodeType.Output, id)

const linksOf = (genome: ReturnType<typeof createGenome>) =>
  createPhenotype(genome)
    .actions.filter(isPhenotypeLinkAction)
    .map(([, from, to, weight]) => [from, to, weight])

describe('DES-HyperNEAT opt-in LEO', () => {
  test('useLeo defaults to false and leaves CPPN init config unchanged', () => {
    expect(defaultDESHyperNEATGenomeOptions.useLeo).toBe(false)
    expect(defaultDESHyperNEATGenomeOptions.leoThreshold).toBe(0)
    expect(CPPN_LEO_OUTPUT).toBe(2)
    expect(createCPPNInitConfig()).toEqual(cppnInitConfig)
    expect(createCPPNInitConfig({ useLeo: false })).toEqual({
      inputs: 5,
      outputs: 2,
    })
    expect(createCPPNInitConfig({ useLeo: true })).toEqual({
      inputs: 5,
      outputs: 3,
    })
  })

  test('useLeo adds Leo output to node/link CPPNs and gates substrate links', async () => {
    const rng = createRNG('11')
    const initConfig = { inputs: 2, outputs: 2 }
    const baseOptions = {
      ...defaultDESHyperNEATGenomeOptions,
      initConfig,
      inputConfig: [
        [
          [-0.5, -0.5],
          [0.5, 0.5],
        ],
      ] as Array<Array<[number, number]>>,
      outputConfig: [
        [
          [-0.5, -0.4],
          [0.5, 0.4],
        ],
      ] as Array<Array<[number, number]>>,
      outputActivation: Activation.Linear,
      maxInputSubstrateDepth: 0,
      maxOutputSubstrateDepth: 0,
      maxHiddenSubstrateDepth: 0,
      enableIdentityMapping: false,
    }

    const genome = createGenome(
      createConfig(),
      createState(),
      { ...baseOptions, useLeo: true },
      topologyInitConfig(initConfig, { ...baseOptions, useLeo: true })
    )
    await genome.connect(rng)

    for (const node of genome.inputs.values()) {
      expect(node.cppn.outputs.size).toBe(3)
      expect(node.cppn.outputs.get(output(CPPN_LEO_OUTPUT))?.activation).toBe(
        Activation.OffsetGaussian
      )
    }

    // Compare ungated vs LEO-gated links when every link CPPN outputs a constant weight of 1.
    for (const link of genome.links.values()) {
      const linkCPPN = link.cppn
      const weightNode = linkCPPN.outputs.get(output(CPPNOutput.Weight))
      if (weightNode !== undefined) {
        weightNode.activation = Activation.None
        weightNode.bias = 1
      }
      const leoNode = linkCPPN.outputs.get(output(CPPN_LEO_OUTPUT))
      if (leoNode !== undefined) {
        leoNode.activation = Activation.OffsetGaussian
        leoNode.bias = 0
      }
      // Zero non-LEO links so the test only measures LEO locality gating.
      for (const l of linkCPPN.links.values()) {
        if (l.to !== output(CPPN_LEO_OUTPUT)) {
          l.weight = 0
          linkCPPN.connections.setEdge(l.from, l.to, 0)
        }
      }
      // Ensure a zero-weight link exists so createPainter evaluates the Weight output's bias.
      const weightLinkKey = toLinkKey(input(0), output(CPPNOutput.Weight))
      if (!linkCPPN.links.has(weightLinkKey)) {
        const weightLink = linkCPPN.createLink(
          {
            from: input(0),
            to: output(CPPNOutput.Weight),
            weight: 0,
            innovation: weightLinkKey,
          },
          null,
          null
        )
        linkCPPN.insertLink(weightLink)
      }
      const leoLinkKey = toLinkKey(input(4), output(CPPN_LEO_OUTPUT))
      const leoLink = linkCPPN.links.get(leoLinkKey)
      if (leoLink !== undefined) {
        leoLink.weight = 0.25
        linkCPPN.connections.setEdge(leoLink.from, leoLink.to, 0.25)
      }
    }

    const gatedLinks = linksOf(genome)
    const ungatedClone = createGenome(
      createConfig(),
      createState(),
      { ...baseOptions, useLeo: false },
      topologyInitConfig(initConfig, { ...baseOptions, useLeo: false }),
      genome.toFactoryOptions()
    )
    const ungatedLinks = linksOf(ungatedClone)

    expect(ungatedLinks).toHaveLength(4)
    expect(gatedLinks.length).toBeGreaterThan(0)
    expect(gatedLinks.length).toBeLessThan(ungatedLinks.length)

    // Serialize / hydrate round-trip preserves identical gated phenotype links.
    const serialized = genome.toJSON()
    const hydrated = createGenome(
      createConfig(serialized.config),
      createState(serialized.state),
      serialized.genomeOptions,
      topologyInitConfig(initConfig, serialized.genomeOptions),
      serialized.factoryOptions
    )
    expect(linksOf(hydrated)).toEqual(gatedLinks)
  })
})
