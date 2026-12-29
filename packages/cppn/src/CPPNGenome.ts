import {
  Activation,
  CoreGenome,
  type InitConfig,
  type LinkFactory,
  type NodeKey,
  NodeType,
  nodeKeyToType,
  resolveOutputActivation,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import {
  createLink as createNEATLink,
  type NEATLinkData,
} from '@neat-evolution/neat'
import type { RNG } from '@neat-evolution/utils'

import type { CPPNContext } from './CPPNContext.ts'
import type { CPPNGenomeData } from './CPPNGenomeData.ts'
import type {
  CPPNGenomeFactoryOptions,
  CPPNNodeData,
} from './CPPNGenomeFactoryOptions.ts'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.ts'
import { type CPPNNode, pickActivation } from './CPPNNode.ts'
import type { CPPNGenomeFactory } from './createGenome.ts'
import { createNodeFactory } from './createNode.ts'

export class CPPNGenome<GO extends CPPNGenomeOptions> extends CoreGenome<
  CPPNContext<GO>
> {
  private mutateNodeActivation(
    nodes: Map<NodeKey, CPPNNode>,
    activationOptions: readonly Activation[],
    rng: RNG
  ): void {
    const size = nodes.size
    if (size === 0) {
      return
    }
    const randomIndex = rng.genIntRange(0, size)
    let i = 0
    for (const node of nodes.values()) {
      if (i === randomIndex) {
        node.activation = activationOptions[
          rng.genIntRange(0, activationOptions.length)
        ] as Activation
        break
      }
      i++
    }
  }

  constructor(
    config: CPPNContext<GO>['Config']['Type'],
    state: CPPNContext<GO>['State']['Type'],
    options: GO,
    initConfig: InitConfig,
    createGenome: CPPNGenomeFactory<GO>,
    factoryOptions?: CPPNGenomeFactoryOptions
  ) {
    const createNode = createNodeFactory<GO>(options)
    const createLink = ((factoryOptions, config, state) => {
      return createNEATLink(
        factoryOptions,
        config as never,
        state as never
      ) as unknown as CPPNContext<GO>['Link']['Type']
    }) as LinkFactory<CPPNContext<GO>>
    super(
      config,
      state,
      options,
      initConfig,
      createNode,
      createLink,
      createGenome,
      factoryOptions
    )
  }

  protected override hydrate(factoryOptions: CPPNGenomeFactoryOptions): void {
    const hiddenNodesData = factoryOptions.hiddenNodes
    for (let i = 0; i < hiddenNodesData.length; i++) {
      const hiddenNodeData = hiddenNodesData[i]
      if (hiddenNodeData == null) {
        continue
      }
      const [id, bias, activation] = hiddenNodeData
      const node = this.createNode(
        { type: NodeType.Hidden, id, bias, activation },
        this.config.node(),
        this.state.node()
      )
      this.hiddenNodes.set(toNodeKey(NodeType.Hidden, id), node)
    }

    const outputNodesData = factoryOptions.outputs
    for (let i = 0; i < outputNodesData.length; i++) {
      const outputNodeData = outputNodesData[i]
      if (outputNodeData == null) {
        continue
      }
      const [id, bias, activation] = outputNodeData
      const node = this.createNode(
        { type: NodeType.Output, id, bias, activation },
        this.config.node(),
        this.state.node()
      )
      this.outputs.set(toNodeKey(NodeType.Output, id), node)
    }

    // Bulk-load links: populate links Map and Connections in one pass.
    // Avoids per-link insertLink() overhead (toLinkKey duplication, cycle checks,
    // addWithKey validation). Safe because factoryOptions is known-good data.
    const linksData = factoryOptions.links
    const linkConfig = this.config.link()
    const linkState = this.state.link()
    let hasRecurrent = false
    for (let i = 0; i < linksData.length; i++) {
      const linkData = linksData[i]
      if (linkData == null) {
        continue
      }
      const [fromKey, toKey, weight, innovation, recurrent] = linkData
      const link = this.createLink(
        recurrent === true
          ? { from: fromKey, to: toKey, weight, innovation, recurrent: true }
          : { from: fromKey, to: toKey, weight, innovation },
        linkConfig,
        linkState
      )
      if (recurrent === true) {
        hasRecurrent = true
      }
      this.links.set(toLinkKey(fromKey, toKey), link)
    }
    // Build Connections graph from feedforward links only — one pass, no per-link overhead
    if (hasRecurrent) {
      const feedforwardLinks: Array<[number, number, number]> = []
      for (let i = 0; i < linksData.length; i++) {
        const linkData = linksData[i]
        if (linkData != null && linkData[4] !== true) {
          feedforwardLinks.push([linkData[0], linkData[1], linkData[2]])
        }
      }
      this.connections.bulkAdd(feedforwardLinks)
    } else {
      this.connections.bulkAdd(
        linksData as unknown as Array<[number, number, number]>
      )
    }
  }

  protected override init(factoryOptions?: CPPNGenomeFactoryOptions): void {
    // Only create inputs if we are not resetting (or if reset just cleared them)
    // Actually, init() is called from constructor, so we always create inputs once.
    const inputsCount = this.initConfig.inputs
    for (let i = 0; i < inputsCount; i++) {
      const node = this.createNode(
        { type: NodeType.Input, id: i },
        this.config.node(),
        this.state.node()
      )
      this.inputs.set(toNodeKey(NodeType.Input, i), node)
    }

    if (factoryOptions != null) {
      this.hydrate(factoryOptions)
    } else {
      // Not random yet: `connect()` picks an activation when the network starts.
      const outputsCount = this.initConfig.outputs
      for (let i = 0; i < outputsCount; i++) {
        const defaultOutputActivation =
          this.genomeOptions.standaloneOutputActivation == null
            ? (this.genomeOptions.outputActivations[0] ?? Activation.Linear)
            : resolveOutputActivation(
                this.genomeOptions.standaloneOutputActivation,
                i
              )
        const node = this.createNode(
          { type: NodeType.Output, id: i, activation: defaultOutputActivation },
          this.config.node(),
          this.state.node()
        )
        this.outputs.set(toNodeKey(NodeType.Output, i), node)
      }
    }
  }

  override async connect(rng: RNG): Promise<void> {
    await super.connect(rng)
    if (this.genomeOptions.standaloneOutputActivation != null) return
    for (const node of this.outputs.values()) {
      node.activation = pickActivation(node.type, this.genomeOptions, rng)
    }
  }

  protected override async mutateAdditional(rng: RNG): Promise<void> {
    if (rng.gen() < this.genomeOptions.mutateHiddenActivationProbability) {
      this.mutateNodeActivation(
        this.hiddenNodes as Map<NodeKey, CPPNNode>,
        this.genomeOptions.hiddenActivations,
        rng
      )
    }

    if (
      this.genomeOptions.standaloneOutputActivation == null &&
      rng.gen() < this.genomeOptions.mutateOutputActivationProbability
    ) {
      this.mutateNodeActivation(
        this.outputs as Map<NodeKey, CPPNNode>,
        this.genomeOptions.outputActivations,
        rng
      )
    }
  }

  getActivation(nodeKey: NodeKey): Activation {
    const type = nodeKeyToType(nodeKey)
    switch (type) {
      case NodeType.Input:
        return (this.inputs.get(nodeKey) as CPPNNode).activation
      case NodeType.Hidden:
        return (this.hiddenNodes.get(nodeKey) as CPPNNode).activation
      case NodeType.Output:
        return (this.outputs.get(nodeKey) as CPPNNode).activation
      default:
        throw new Error('Unknown node type')
    }
  }

  getBias(nodeKey: NodeKey): number {
    const type = nodeKeyToType(nodeKey)
    switch (type) {
      case NodeType.Input:
        return (this.inputs.get(nodeKey) as CPPNNode).bias
      case NodeType.Hidden:
        return (this.hiddenNodes.get(nodeKey) as CPPNNode).bias
      case NodeType.Output:
        return (this.outputs.get(nodeKey) as CPPNNode).bias
      default:
        throw new Error('Unknown node type')
    }
  }

  override toJSON(): CPPNGenomeData<GO> {
    return {
      config: this.config.toJSON(),
      state: this.state.toJSON(),
      genomeOptions: this.genomeOptions,
      factoryOptions: this.toFactoryOptions(),
    }
  }

  override toFactoryOptions(): CPPNGenomeFactoryOptions {
    const hiddenNodes: CPPNNodeData[] = new Array(this.hiddenNodes.size)
    const outputs: CPPNNodeData[] = new Array(this.outputs.size)
    const links: NEATLinkData[] = new Array(this.links.size)

    let i = 0
    for (const node of this.hiddenNodes.values()) {
      hiddenNodes[i++] = [node.id, node.bias, node.activation]
    }
    i = 0
    for (const node of this.outputs.values()) {
      outputs[i++] = [node.id, node.bias, node.activation]
    }
    i = 0
    for (const link of this.links.values()) {
      links[i++] =
        link.recurrent === true
          ? [link.from, link.to, link.weight, link.innovation, true]
          : [link.from, link.to, link.weight, link.innovation]
    }

    const result: CPPNGenomeFactoryOptions = {
      hiddenNodes,
      outputs,
      links,
    }
    return result
  }
}
