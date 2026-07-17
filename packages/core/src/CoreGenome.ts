import type { RNG } from '@neat-evolution/utils'
import { Connections } from './Connections.js'
import type { AlgorithmContext } from './contexts/AlgorithmContext.js'
import type {
  ConfigTypeOf,
  GenomeDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  GenomeTypeOf,
  LinkTypeOf,
  NodeTypeOf,
  StateTypeOf,
} from './contexts/helpers.js'
import type { Genome } from './genome/Genome.js'
import type { GenomeFactory } from './genome/GenomeFactory.js'
import type { InitConfig } from './genome/InitConfig.js'
import type { LinkFactory } from './link/LinkFactory.js'
import type { LinkFactoryOptions } from './link/LinkFactoryOptions.js'
import { type LinkKey, toLinkKey } from './link/linkRefToKey.js'
import type { NodeFactory } from './node/NodeFactory.js'
import type { NodeRef } from './node/NodeRef.js'
import { NodeType } from './node/NodeType.js'
import { nodeKeyToId, nodeKeyToType } from './node/nodeKeyToRef.js'
import { type NodeKey, nodeRefToKey } from './node/nodeRefToKey.js'
import type { InnovationKey } from './state/hashInnovationKey.js'

export class CoreGenome<Ctx extends AlgorithmContext> implements Genome<Ctx> {
  public readonly config: ConfigTypeOf<Ctx>
  public readonly state: StateTypeOf<Ctx>
  public readonly genomeOptions: GenomeOptionsOf<Ctx>
  public readonly initConfig: InitConfig
  public revision: number

  public readonly inputs: Map<NodeKey, NodeTypeOf<Ctx>>
  public readonly hiddenNodes: Map<NodeKey, NodeTypeOf<Ctx>>
  public readonly outputs: Map<NodeKey, NodeTypeOf<Ctx>>
  public readonly links: Map<LinkKey, LinkTypeOf<Ctx>>
  public readonly connections: Connections<NodeKey, number>

  public readonly createNode: NodeFactory<Ctx>
  public readonly createLink: LinkFactory<Ctx>
  public readonly createGenome: GenomeFactory<Ctx>

  constructor(
    config: ConfigTypeOf<Ctx>,
    state: StateTypeOf<Ctx>,
    genomeOptions: GenomeOptionsOf<Ctx>,
    initConfig: InitConfig,
    createNode: NodeFactory<Ctx>,
    createLink: LinkFactory<Ctx>,
    createGenome: GenomeFactory<Ctx>,
    factoryOptions?: GenomeFactoryOptionsOf<Ctx>
  ) {
    this.config = config
    this.genomeOptions = genomeOptions
    this.initConfig = initConfig
    this.state = state
    this.createNode = createNode
    this.createLink = createLink
    this.createGenome = createGenome
    this.revision = factoryOptions?.revision ?? 0
    if (!Number.isSafeInteger(this.revision) || this.revision < 0) {
      throw new Error('Genome revision must be a nonnegative safe integer')
    }

    this.inputs = new Map<NodeKey, NodeTypeOf<Ctx>>()
    this.hiddenNodes = new Map<NodeKey, NodeTypeOf<Ctx>>()
    this.outputs = new Map<NodeKey, NodeTypeOf<Ctx>>()
    this.links = new Map<LinkKey, LinkTypeOf<Ctx>>()
    this.connections = new Connections<NodeKey, number>()

    this.init(factoryOptions)
  }

  protected init(factoryOptions?: GenomeFactoryOptionsOf<Ctx>): void {
    const inputsCount = this.initConfig.inputs
    for (let i = 0; i < inputsCount; i++) {
      const node = this.createNode(
        { type: NodeType.Input, id: i },
        this.config.node(),
        this.state.node()
      )
      this.inputs.set(nodeRefToKey(node), node)
    }

    const outputsCount = this.initConfig.outputs
    for (let i = 0; i < outputsCount; i++) {
      const node = this.createNode(
        { type: NodeType.Output, id: i },
        this.config.node(),
        this.state.node()
      )
      this.outputs.set(nodeRefToKey(node), node)
    }

    if (factoryOptions != null) {
      // Inlined hydration for better performance and simplicity
      this.hydrate(factoryOptions)
    }
  }

  protected hydrate(_factoryOptions: GenomeFactoryOptionsOf<Ctx>): void {
    // To be implemented in subclasses if they use specialized factory options
  }

  clone(): GenomeTypeOf<Ctx> {
    return this.createGenome(
      this.config,
      this.state,
      this.genomeOptions,
      this.initConfig,
      this.toFactoryOptions()
    )
  }

  async mutate(rng: RNG): Promise<void> {
    const neatConfig = this.config.neat()
    if (rng.gen() < neatConfig.addNodeProbability) {
      await this.mutationAddNode(rng)
    }

    if (rng.gen() < neatConfig.addLinkProbability) {
      await this.mutationAddLink(rng)
    }

    if (rng.gen() < neatConfig.removeLinkProbability) {
      this.mutationRemoveLink(rng)
    }

    if (rng.gen() < neatConfig.removeNodeProbability) {
      this.mutationRemoveNode(rng)
    }

    if (rng.gen() < neatConfig.mutateLinkWeightProbability) {
      this.mutateLinkWeight(rng)
    }

    const biasOpts = this.genomeOptions as {
      mutateHiddenBiasProbability?: number
      mutateHiddenBiasSize?: number
      mutateOutputBiasProbability?: number
      mutateOutputBiasSize?: number
    }
    this.mutateNodeBias(
      this.hiddenNodes,
      biasOpts.mutateHiddenBiasProbability ?? 0,
      biasOpts.mutateHiddenBiasSize ?? 0.03,
      rng
    )
    this.mutateNodeBias(
      this.outputs,
      biasOpts.mutateOutputBiasProbability ?? 0,
      biasOpts.mutateOutputBiasSize ?? 0.03,
      rng
    )

    await this.mutateAdditional(rng)
    this.revision++
  }

  protected async mutateAdditional(_rng: RNG): Promise<void> {}

  commitUpdateRevision(
    sourceRevision: number,
    successorRevision: number
  ): void {
    if (this.revision !== sourceRevision) {
      throw new Error(
        `Stale genome update revision ${sourceRevision}; expected ${this.revision}`
      )
    }
    if (successorRevision !== sourceRevision + 1) {
      throw new Error('Genome update must advance exactly one revision')
    }
    this.revision = successorRevision
  }

  protected mutateNodeBias(
    nodes: Map<NodeKey, NodeTypeOf<Ctx>>,
    probability: number,
    biasSize: number,
    rng: RNG
  ): void {
    if (probability <= 0 || nodes.size === 0) {
      return
    }
    if (rng.gen() >= probability) {
      return
    }
    const randomIndex = rng.genIntRange(0, nodes.size)
    let i = 0
    for (const node of nodes.values()) {
      if (i === randomIndex) {
        node.bias += (rng.gen() - 0.5) * 2.0 * biasSize
        break
      }
      i++
    }
  }

  distance(other: GenomeTypeOf<Ctx>): number {
    const neatConfig = this.config.neat()

    let linkDifferences = 0
    let weightDistance = 0
    let linkMatchingCount = 0

    const thisLinks = this.links
    const otherLinks = other.links

    for (const [linkKey, link] of thisLinks) {
      const link2 = otherLinks.get(linkKey)
      if (link2 !== undefined) {
        weightDistance += link.distance(link2)
        linkMatchingCount++
      } else {
        linkDifferences++
      }
    }

    linkDifferences += otherLinks.size - linkMatchingCount
    const linkUnionSize = thisLinks.size + otherLinks.size - linkMatchingCount
    const linkDist =
      linkUnionSize === 0
        ? 0
        : (linkDifferences + weightDistance) / linkUnionSize

    let nodeDifferences = 0
    let nodeDistance = 0
    let nodeMatchingCount = 0
    let thisNodeCount = this.hiddenNodes.size
    let otherNodeCount = other.hiddenNodes.size

    // Always compare hidden nodes
    for (const [nodeKey, node] of this.hiddenNodes) {
      const node2 = other.hiddenNodes.get(nodeKey)
      if (node2 !== undefined) {
        nodeDistance += node.distance(node2)
        nodeMatchingCount++
      } else {
        nodeDifferences++
      }
    }

    // Optionally compare input and output nodes
    if (!neatConfig.onlyHiddenNodeDistance) {
      thisNodeCount += this.inputs.size + this.outputs.size
      otherNodeCount += other.inputs.size + other.outputs.size

      for (const [nodeKey, node] of this.inputs) {
        const node2 = other.inputs.get(nodeKey)
        if (node2 !== undefined) {
          nodeDistance += node.distance(node2)
          nodeMatchingCount++
        } else {
          nodeDifferences++
        }
      }

      for (const [nodeKey, node] of this.outputs) {
        const node2 = other.outputs.get(nodeKey)
        if (node2 !== undefined) {
          nodeDistance += node.distance(node2)
          nodeMatchingCount++
        } else {
          nodeDifferences++
        }
      }
    }

    nodeDifferences += otherNodeCount - nodeMatchingCount
    const nodeUnionSize = thisNodeCount + otherNodeCount - nodeMatchingCount

    const nodeDist =
      nodeUnionSize === 0 ? 0 : (nodeDifferences + nodeDistance) / nodeUnionSize

    return (
      neatConfig.linkDistanceWeight * linkDist +
      (1 - neatConfig.linkDistanceWeight) * nodeDist
    )
  }

  crossover(
    other: GenomeTypeOf<Ctx>,
    fitness: number,
    otherFitness: number,
    rng: RNG
  ): GenomeTypeOf<Ctx> {
    const [parent1, parent2] =
      fitness > otherFitness ? [this, other] : [other, this]

    const genome = this.createGenome(
      this.config,
      this.state,
      this.genomeOptions,
      this.initConfig
    )
    // Crossover is assembled from parent genes. Factories initialize required
    // I/O nodes for fresh genomes, so clear those defaults before copying the
    // fitter parent's possibly sparse or generalized node layout.
    genome.inputs.clear()
    genome.hiddenNodes.clear()
    genome.outputs.clear()

    const parent2Links = parent2.links
    for (const [linkKey, link] of parent1.links) {
      const link2 = parent2Links.get(linkKey)
      if (link2 !== undefined) {
        genome.insertLink(
          link.crossover(link2, fitness, otherFitness, rng),
          true
        )
      } else {
        genome.insertLink(link.clone(), true)
      }
    }

    const parent2Inputs = parent2.inputs
    for (const [nodeKey, node] of parent1.inputs) {
      const node2 = parent2Inputs.get(nodeKey)
      if (node2 !== undefined) {
        genome.inputs.set(
          nodeKey,
          node.crossover(node2, fitness, otherFitness, rng)
        )
      } else {
        genome.inputs.set(nodeKey, node.clone())
      }
    }

    const parent2Hidden = parent2.hiddenNodes
    for (const [nodeKey, node] of parent1.hiddenNodes) {
      const node2 = parent2Hidden.get(nodeKey)
      if (node2 !== undefined) {
        genome.hiddenNodes.set(
          nodeKey,
          node.crossover(node2, fitness, otherFitness, rng)
        )
      } else {
        genome.hiddenNodes.set(nodeKey, node.clone())
      }
    }

    const parent2Outputs = parent2.outputs
    for (const [nodeKey, node] of parent1.outputs) {
      const node2 = parent2Outputs.get(nodeKey)
      if (node2 !== undefined) {
        genome.outputs.set(
          nodeKey,
          node.crossover(node2, fitness, otherFitness, rng)
        )
      } else {
        genome.outputs.set(nodeKey, node.clone())
      }
    }

    return genome
  }

  getNode(nodeRef: NodeRef): NodeTypeOf<Ctx> | undefined {
    switch (nodeRef.type) {
      case NodeType.Input:
        return this.inputs.get(nodeRefToKey(nodeRef))
      case NodeType.Hidden:
        return this.hiddenNodes.get(nodeRefToKey(nodeRef))
      case NodeType.Output:
        return this.outputs.get(nodeRefToKey(nodeRef))
      default:
        return undefined
    }
  }

  getNodeByKey(nodeKey: NodeKey): NodeTypeOf<Ctx> | undefined {
    const type = nodeKeyToType(nodeKey)
    switch (type) {
      case NodeType.Input:
        return this.inputs.get(nodeKey)
      case NodeType.Hidden:
        return this.hiddenNodes.get(nodeKey)
      case NodeType.Output:
        return this.outputs.get(nodeKey)
      default:
        return undefined
    }
  }

  async splitLink(
    from: NodeKey,
    to: NodeKey,
    newNodeKey: NodeKey,
    isSafe?: boolean,
    rng?: RNG
  ): Promise<void> {
    const linkKey = toLinkKey(from, to)
    const link = this.links.get(linkKey) as LinkTypeOf<Ctx>
    if (link == null) {
      throw new Error('Unable to split nonexistent link')
    }

    this.links.delete(linkKey)
    this.connections.deleteWithKey(from, to, linkKey)

    const shouldReuseExistingNode = !this.hiddenNodes.has(newNodeKey)
    const newNode =
      this.hiddenNodes.get(newNodeKey) ??
      this.createNode(
        { type: nodeKeyToType(newNodeKey), id: nodeKeyToId(newNodeKey) },
        this.config.node(),
        this.state.node(),
        rng
      )

    this.hiddenNodes.set(
      newNodeKey,
      !shouldReuseExistingNode ? newNode.clone() : newNode
    )

    type LinkDetails = [
      from: NodeKey,
      to: NodeKey,
      innovationNumber: InnovationKey,
    ]
    let link1Details: LinkDetails
    let link2Details: LinkDetails

    if (nodeKeyToType(from) === NodeType.Input) {
      link1Details = [
        newNodeKey,
        to,
        await this.state.getConnectInnovation(newNodeKey, to),
      ]
      link2Details = [
        from,
        newNodeKey,
        await this.state.getConnectInnovation(from, newNodeKey),
      ]
    } else {
      link1Details = [
        from,
        newNodeKey,
        await this.state.getConnectInnovation(from, newNodeKey),
      ]
      link2Details = [
        newNodeKey,
        to,
        await this.state.getConnectInnovation(newNodeKey, to),
      ]
    }
    const link1 = await link.identity(
      {
        from: link1Details[0],
        to: link1Details[1],
        weight: 1.0,
        innovation: link1Details[2],
      },
      rng
    )
    const link2 = link.cloneWith({
      from: link2Details[0],
      to: link2Details[1],
      weight: link.weight,
      innovation: link2Details[2],
    })
    this.insertLink(link1, isSafe ?? shouldReuseExistingNode)
    this.insertLink(link2, isSafe ?? shouldReuseExistingNode)
  }

  insertLink(link: LinkTypeOf<Ctx>, isSafe?: boolean): void {
    const linkKey = toLinkKey(link.from, link.to)
    const knownNotToCreateCycle =
      isSafe === true || !this.connections.createsCycle(link.from, link.to)

    if (knownNotToCreateCycle) {
      this.links.set(linkKey, link)
      this.connections.addWithKey(
        link.from,
        link.to,
        link.weight,
        linkKey,
        true
      )
    }
  }

  mutateLinkWeight(rng: RNG): void {
    const linkSize = this.links.size
    if (linkSize === 0) {
      return
    }
    const neatConfig = this.config.neat()

    const updateLinkWeight = (link: LinkTypeOf<Ctx>, delta: number): void => {
      link.weight += delta
      this.connections.setEdge(link.from, link.to, link.weight)
    }

    if (neatConfig.mutateOnlyOneLink) {
      const linkIndex = rng.genIntRange(0, linkSize)
      let i = 0
      for (const link of this.links.values()) {
        if (i === linkIndex) {
          updateLinkWeight(
            link,
            (rng.gen() - 0.5) * 2.0 * neatConfig.mutateLinkWeightSize
          )
          break
        }
        i++
      }
    } else {
      const weightSize = neatConfig.mutateLinkWeightSize
      for (const link of this.links.values()) {
        updateLinkWeight(link, (rng.gen() - 0.5) * 2 * weightSize)
      }
    }
  }

  async mutationAddNode(rng: RNG): Promise<void> {
    const linkSize = this.links.size
    if (linkSize === 0) {
      return
    }
    const linksArray = Array.from(this.links.values())

    for (let i = 0; i < 50; i++) {
      const linkIndex = rng.genIntRange(0, linkSize)
      const link = linksArray[linkIndex]
      if (link == null) {
        continue
      }

      const newNodeKey = await this.state
        .neat()
        .getSplitInnovation(link.from, link.to)

      const linkFromKey = toLinkKey(link.from, newNodeKey)
      const linkToKey = toLinkKey(newNodeKey, link.to)

      if (!this.links.has(linkFromKey) && !this.links.has(linkToKey)) {
        await this.splitLink(link.from, link.to, newNodeKey, true, rng)
        break
      }
    }
  }

  async mutationAddLink(rng: RNG): Promise<void> {
    const numTargets = this.hiddenNodes.size + this.outputs.size

    if (
      (this.inputs.size === 0 && this.hiddenNodes.size === 0) ||
      numTargets === 0
    ) {
      return
    }

    // --- Source selection: two-pass weighted random, zero allocation ---
    // Pass 1: compute total weight
    let totalWeight = 0
    for (const nodes of [this.inputs, this.hiddenNodes]) {
      for (const [nodeKey] of nodes) {
        const edgeCount = this.connections.getTargetsLength(nodeKey)
        const weight = numTargets - edgeCount
        if (weight > 0) {
          totalWeight += weight
        }
      }
    }

    if (totalWeight <= 0) {
      return
    }

    // Pass 2: walk with random threshold to find source
    let threshold = rng.genIntRange(1, totalWeight + 1)
    let source: NodeTypeOf<Ctx> | undefined
    for (const nodes of [this.inputs, this.hiddenNodes]) {
      for (const [nodeKey, node] of nodes) {
        const edgeCount = this.connections.getTargetsLength(nodeKey)
        const weight = numTargets - edgeCount
        if (weight > 0) {
          threshold -= weight
          if (threshold <= 0) {
            source = node
            break
          }
        }
      }
      if (source !== undefined) break
    }
    if (source === undefined) {
      return
    }
    const sourceKey = nodeRefToKey(source)

    // --- Target selection: build candidate array, shuffle, probe ---
    // We still need to filter out existing links, so we must iterate candidates.
    // But we can avoid the separate array when there are few candidates.
    const targetNodes: NodeTypeOf<Ctx>[] = []
    for (const nodes of [this.hiddenNodes, this.outputs]) {
      for (const [nodeKey, node] of nodes) {
        if (!this.links.has(toLinkKey(sourceKey, nodeKey))) {
          targetNodes.push(node)
        }
      }
    }

    // Partial Fisher-Yates: only shuffle what we'll actually test
    const maxAttempts = Math.min(targetNodes.length, 50)
    for (let i = 0; i < maxAttempts; i++) {
      const j = rng.genIntRange(i, targetNodes.length)
      if (i !== j) {
        const tmp = targetNodes[i] as NodeTypeOf<Ctx>
        targetNodes[i] = targetNodes[j] as NodeTypeOf<Ctx>
        targetNodes[j] = tmp
      }
      const target = targetNodes[i]
      if (target == null) {
        continue
      }
      const targetKey = nodeRefToKey(target)
      if (!this.connections.createsCycle(sourceKey, targetKey)) {
        const innovation = await this.state
          .neat()
          .getConnectInnovation(sourceKey, targetKey)

        const weight =
          (rng.gen() - 0.5) * 2.0 * this.config.neat().initialLinkWeightSize

        const linkFactoryOptions: LinkFactoryOptions = {
          from: sourceKey,
          to: targetKey,
          weight,
          innovation,
        }
        const link = this.createLink(
          linkFactoryOptions,
          this.config.link(),
          this.state.link()
        )

        this.insertLink(link, true)
        break
      }
    }
  }

  mutationRemoveLink(rng: RNG): void {
    const linkSize = this.links.size
    if (linkSize === 0) {
      return
    }

    const randomIndex = rng.genIntRange(0, linkSize)
    let currentIndex = 0

    for (const [linkKey, link] of this.links) {
      if (currentIndex === randomIndex) {
        this.links.delete(linkKey)
        this.connections.delete(link.from, link.to)
        break
      }
      currentIndex++
    }
  }

  mutationRemoveNode(rng: RNG): void {
    const hiddenSize = this.hiddenNodes.size
    if (hiddenSize === 0) {
      return
    }

    const randomIndex = rng.genIntRange(0, hiddenSize)
    let currentIndex = 0

    for (const nodeKey of this.hiddenNodes.keys()) {
      if (currentIndex === randomIndex) {
        this.hiddenNodes.delete(nodeKey)

        for (const connection of this.connections.deleteNode(nodeKey)) {
          this.links.delete(toLinkKey(connection[0], connection[1]))
        }
        break
      }
      currentIndex++
    }
  }

  toJSON(): GenomeDataOf<Ctx> {
    throw new Error('toJSON not implemented.')
  }

  toFactoryOptions(): GenomeFactoryOptionsOf<Ctx> {
    throw new Error('toFactoryOptions not implemented.')
  }
}
