import {
  CoreGenome,
  type InitConfig,
  type LinkFactoryOptions,
  NodeType,
  toNodeKey,
} from '@neat-evolution/core'

import { createGenome } from './createGenome.ts'
import { createLink } from './createLink.ts'
import { createNode } from './createNode.ts'
import type { NEATContext } from './NEATContext.ts'
import type { NEATGenomeData } from './NEATGenomeData.ts'
import type {
  NEATGenomeFactoryOptions,
  NEATHiddenNodeData,
  NEATLinkData,
  NEATOutputNodeData,
} from './NEATGenomeFactoryOptions.ts'
import type { NEATGenomeOptions } from './NEATGenomeOptions.ts'

export class NEATGenome extends CoreGenome<NEATContext> {
  constructor(
    config: NEATContext['Config']['Type'],
    state: NEATContext['State']['Type'],
    options: NEATGenomeOptions,
    initConfig: InitConfig,
    factoryOptions?: NEATGenomeFactoryOptions
  ) {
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

  protected override hydrate(factoryOptions: NEATGenomeFactoryOptions): void {
    const hiddenNodesData = factoryOptions.hiddenNodes
    for (let i = 0; i < hiddenNodesData.length; i++) {
      const nodeData = hiddenNodesData[i]
      if (nodeData == null) {
        continue
      }
      const [id, bias] = typeof nodeData === 'number' ? [nodeData, 0] : nodeData
      const node = this.createNode(
        { type: NodeType.Hidden, id, bias },
        this.config.node(),
        this.state.node()
      )
      this.hiddenNodes.set(toNodeKey(NodeType.Hidden, id), node)
    }

    const outputsData = factoryOptions.outputs
    if (outputsData != null) {
      for (const [id, bias] of outputsData) {
        const node = this.outputs.get(toNodeKey(NodeType.Output, id))
        if (node == null) {
          throw new Error(`Cannot hydrate missing output node ${id}`)
        }
        node.bias = bias
      }
    }

    const linksData = factoryOptions.links
    for (let i = 0; i < linksData.length; i++) {
      const linkData = linksData[i]
      if (linkData == null) {
        continue
      }
      const [fromKey, toKey, weight, innovation, recurrent] = linkData
      const linkFactoryOptions: LinkFactoryOptions =
        recurrent === true
          ? { from: fromKey, to: toKey, weight, innovation, recurrent: true }
          : { from: fromKey, to: toKey, weight, innovation }
      const link = this.createLink(
        linkFactoryOptions,
        this.config.link(),
        this.state.link()
      )
      this.insertLink(link, true)
    }
  }

  override init(factoryOptions?: NEATGenomeFactoryOptions): void {
    super.init(factoryOptions)
  }

  override toJSON(): NEATGenomeData {
    return {
      config: this.config.toJSON(),
      state: this.state.toJSON(),
      genomeOptions: this.genomeOptions,
      factoryOptions: this.toFactoryOptions(),
    }
  }

  override toFactoryOptions(): NEATGenomeFactoryOptions {
    const hiddenNodes: NEATHiddenNodeData[] = new Array(this.hiddenNodes.size)
    const links: NEATLinkData[] = new Array(this.links.size)
    const outputs: NEATOutputNodeData[] = []

    let i = 0
    for (const node of this.hiddenNodes.values()) {
      hiddenNodes[i++] = node.bias === 0 ? node.id : [node.id, node.bias]
    }

    for (const node of this.outputs.values()) {
      if (node.bias !== 0) outputs.push([node.id, node.bias])
    }

    i = 0
    for (const link of this.links.values()) {
      links[i++] =
        link.recurrent === true
          ? [link.from, link.to, link.weight, link.innovation, true]
          : [link.from, link.to, link.weight, link.innovation]
    }

    const result: NEATGenomeFactoryOptions = {
      hiddenNodes,
      links,
    }
    if (outputs.length > 0) result.outputs = outputs
    return result
  }
}
