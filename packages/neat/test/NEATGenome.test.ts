import {
  defaultNEATConfigOptions,
  type InitConfig,
  type NEATConfigOptions,
  NodeType,
  nodeKeyToType,
  nodeRefToKey,
  toNodeKey,
  toLinkKey,
} from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { beforeEach, describe, expect, test } from 'vite-plus/test'

import { createConfig } from '../src/createConfig.ts'
import { createGenome } from '../src/createGenome.ts'
import { createState } from '../src/createState.ts'
import type { NEATConfig } from '../src/NEATConfig.ts'
import type { NEATGenome } from '../src/NEATGenome.ts'
import type { NEATGenomeData } from '../src/NEATGenomeData.ts'
import type {
  NEATHiddenNodeData,
  NEATLinkData,
} from '../src/NEATGenomeFactoryOptions.ts'
import {
  defaultNEATGenomeOptions,
  type NEATGenomeOptions,
} from '../src/NEATGenomeOptions.ts'
import type { NEATLink } from '../src/NEATLink.ts'
import type { NEATNode } from '../src/NEATNode.ts'
import type { NEATState } from '../src/NEATState.ts'

describe('NEATGenome class', () => {
  let configProvider: NEATConfig
  let initConfig: InitConfig
  let genomeOptions: NEATGenomeOptions
  let state: NEATState
  let defaultData: NEATGenomeData

  let createSeasonedGenome: () => Promise<NEATGenome>

  beforeEach(() => {
    configProvider = createConfig({ neat: defaultNEATConfigOptions })
    state = createState()
    initConfig = {
      inputs: 1,
      outputs: 1,
    }
    genomeOptions = {
      ...defaultNEATGenomeOptions,
    }
    defaultData = {
      config: configProvider.toJSON(),
      state: state.toJSON(),
      genomeOptions,
      factoryOptions: {
        hiddenNodes: [],
        links: [],
      },
    }
    createSeasonedGenome = async () => {
      const options = {
        ...configProvider.neatConfig,
        addNodeProbability: 1,
        addLinkProbability: 1,
        removeLinkProbability: 0,
        removeNodeProbability: 0,
        mutateLinkWeightProbability: 0,
      }
      const config = createConfig({ neat: options })
      const genome = createGenome(config, state, genomeOptions, initConfig)
      for (let i = 0; i < 50; i++) {
        await genome.mutate(createRNG('test'))
      }
      return genome
    }
  })

  describe('NEATGenome constructor', () => {
    test('should correctly initialize', () => {
      const genome = createGenome(
        configProvider,
        state,
        genomeOptions,
        initConfig
      )
      expect(genome).toBeDefined()
    })

    test('should properly initialize with default values', () => {
      const genome = createGenome(
        configProvider,
        state,
        genomeOptions,
        initConfig
      )

      expect(genome.inputs.size).toBe(initConfig.inputs)
      expect(genome.outputs.size).toBe(initConfig.outputs)
      expect(genome.hiddenNodes.size).toBe(0)
      expect(genome.links.size).toBe(0)
    })

    describe('NEATGenome toJSON', () => {
      let inputNode: [type: NodeType, id: number]
      let node1: [type: NodeType, id: number]
      let outputNode: [type: NodeType, id: number]
      let hiddenNodes: NEATHiddenNodeData[]
      let links: NEATLinkData[]
      let data: NEATGenomeData

      beforeEach(() => {
        inputNode = [NodeType.Input, 0]
        node1 = [NodeType.Hidden, 1]
        outputNode = [NodeType.Output, 0]
        hiddenNodes = [node1[1]]
        links = [
          [
            toNodeKey(...inputNode),
            toNodeKey(...node1),
            1,
            toLinkKey(toNodeKey(...inputNode), toNodeKey(...node1)),
          ],
          [
            toNodeKey(...node1),
            toNodeKey(...outputNode),
            1,
            toLinkKey(toNodeKey(...node1), toNodeKey(...outputNode)),
          ],
        ]
        data = {
          ...defaultData,
          factoryOptions: { hiddenNodes, links },
        }
      })

      test('should properly hydrate from given data', () => {
        const genome = createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig,
          data.factoryOptions
        )
        expect(genome.hiddenNodes.size).toBe(
          data.factoryOptions.hiddenNodes.length
        )
        expect(genome.links.size).toBe(data.factoryOptions.links.length)
      })
      test('should match exported data after hydrating', () => {
        const genome = createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig,
          data.factoryOptions
        )
        expect(genome.toJSON()).toEqual(data)
      })
    })
  })

  describe('mutate', () => {
    const quiet = {
      mutateLinkWeightProbability: 0,
      mutateBiasProbability: 0,
      addNodeProbability: 0,
      addLinkProbability: 0,
      removeNodeProbability: 0,
      removeLinkProbability: 0,
    }
    /** A network with 100 links, before and after one mutation. */
    const mutateOnce = async (neat: Partial<NEATConfigOptions>) => {
      const genome = createGenome(
        createConfig({ neat: { ...quiet, ...neat } }),
        state,
        genomeOptions,
        { inputs: 10, outputs: 10 }
      )
      await genome.connect(createRNG('connect'))
      const read = () => ({
        weights: Array.from(genome.links.values(), ({ weight }) => weight),
        biases: Array.from(genome.outputs.values(), ({ bias }) => bias),
      })
      const before = read()
      await genome.mutate(createRNG('mutate'))
      const after = read()
      const steps = (key: 'weights' | 'biases') =>
        after[key].flatMap((value, i) => {
          const step = Math.abs(value - (before[key][i] ?? 0))
          return step > 0 ? [step] : []
        })
      return { weights: steps('weights'), biases: steps('biases') }
    }

    test('moves a share of the weights by a limited step', async () => {
      const { weights, biases } = await mutateOnce({
        mutateLinkWeightProbability: 1,
        mutateLinkWeightShare: 0.3,
        mutateLinkWeightSize: 0.2,
      })
      expect(weights.length).toBeGreaterThan(15)
      expect(weights.length).toBeLessThan(45)
      expect(Math.max(...weights)).toBeLessThanOrEqual(0.2)
      expect(biases).toHaveLength(0)
    })

    test('moves one weight when the share is 0', async () => {
      const { weights } = await mutateOnce({
        mutateLinkWeightProbability: 1,
        mutateLinkWeightShare: 0,
      })
      expect(weights).toHaveLength(1)
    })

    test('moves one bias', async () => {
      const { weights, biases } = await mutateOnce({
        mutateBiasProbability: 1,
        mutateBiasSize: 0.1,
      })
      expect(weights).toHaveLength(0)
      expect(biases).toHaveLength(1)
      expect(biases[0]).toBeLessThanOrEqual(0.1)
    })
  })

  describe('mutationAddLink', () => {
    test('should add a new link with fresh genome', async () => {
      const genome = createGenome(
        configProvider,
        state,
        genomeOptions,
        initConfig
      )

      await genome.mutationAddLink(createRNG('test'))

      const x = genome.config.neat().initialLinkWeightSize
      expect(genome.links.size).toBe(1)
      const newLink = Array.from(genome.links.values())[0] as NEATLink
      expect(nodeKeyToType(newLink.from)).toBe(NodeType.Input)
      expect(nodeKeyToType(newLink.to)).toBe(NodeType.Output)
      expect(newLink.weight).toBeGreaterThanOrEqual(-x)
      expect(newLink.weight).toBeLessThanOrEqual(x)
      expect(newLink.innovation).toBe(toLinkKey(newLink.from, newLink.to))
    })

    describe('mutationAddNode', () => {
      test('should add a new node with fresh genome', async () => {
        const genome = createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig
        )

        await genome.mutationAddLink(createRNG('test'))
        await genome.mutationAddNode(createRNG('test'))

        const inputNode = Array.from(genome.inputs.values())[0] as NEATNode
        const hiddenNode = Array.from(
          genome.hiddenNodes.values()
        )[0] as NEATNode
        const outputNode = Array.from(genome.outputs.values())[0] as NEATNode
        const links = Array.from(genome.links.values()) as NEATLink[]
        expect(links.length).toBe(2)
        expect(links[0]?.from).toBe(nodeRefToKey(hiddenNode))
        expect(links[0]?.to).toBe(nodeRefToKey(outputNode))
        expect(links[1]?.from).toBe(nodeRefToKey(inputNode))
        expect(links[1]?.to).toBe(nodeRefToKey(hiddenNode))
      })

      test('should correctly configure links, hiddenNodes and connections', async () => {
        const genome = createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig
        )

        await genome.mutationAddLink(createRNG('test'))
        await genome.mutationAddNode(createRNG('test'))

        expect(genome.links.size).toBe(2)
        expect(genome.hiddenNodes.size).toBe(1)
        expect(Array.from(genome.connections.nodes())).toHaveLength(3)
      })
    })

    describe('mutationRemoveNode', () => {
      test('should remove a new node with fresh genome', async () => {
        const genome = createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig
        )

        await genome.mutationAddLink(createRNG('test'))
        await genome.mutationAddNode(createRNG('test'))
        genome.mutationRemoveNode(createRNG('test'))

        expect(Array.from(genome.links.entries())).toEqual([])
        expect(Array.from(genome.hiddenNodes.entries())).toEqual([])
        expect(Array.from(genome.connections.nodes())).toEqual([])
      })
    })

    describe('mutationRemoveLink', () => {
      test('should remove a link from a fresh genome', async () => {
        const genome = createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig
        )

        await genome.mutationAddLink(createRNG('test'))
        expect(genome.links.size).toBe(1)

        genome.mutationRemoveLink(createRNG('test'))
        expect(genome.links.size).toBe(0)
      })

      test('should remove a link from a seasoned genome', async () => {
        const genome = await createSeasonedGenome()
        const size = genome.links.size
        genome.mutationRemoveLink(createRNG('test'))
        expect(genome.links.size).toBe(size - 1)
      })
    })
  })
})
