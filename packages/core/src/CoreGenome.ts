import type { RNG } from '@neat-evolution/utils'
import { Connections } from './Connections.ts'
import type { AlgorithmContext } from './contexts/AlgorithmContext.ts'
import type {
  ConfigTypeOf,
  GenomeDataOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  GenomeTypeOf,
  LinkTypeOf,
  NodeTypeOf,
  StateTypeOf,
} from './contexts/helpers.ts'
import type { Genome } from './genome/Genome.ts'
import type { GenomeFactory } from './genome/GenomeFactory.ts'
import type { InitConfig } from './genome/InitConfig.ts'
import type { LinkFactory } from './link/LinkFactory.ts'
import type { LinkFactoryOptions } from './link/LinkFactoryOptions.ts'
import { type LinkKey, toLinkKey } from './link/linkRefToKey.ts'
import type { NodeFactory } from './node/NodeFactory.ts'
import { nodeKeyToId, nodeKeyToType } from './node/nodeKeyToRef.ts'
import type { NodeRef } from './node/NodeRef.ts'
import { type NodeKey, nodeRefToKey } from './node/nodeRefToKey.ts'
import { NodeType } from './node/NodeType.ts'
import type { InnovationKey } from './state/hashInnovationKey.ts'

export class CoreGenome<Ctx extends AlgorithmContext> implements Genome<Ctx> {
  public readonly config: ConfigTypeOf<Ctx>
  public readonly state: StateTypeOf<Ctx>
  public readonly genomeOptions: GenomeOptionsOf<Ctx>
  public readonly initConfig: InitConfig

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

    if (rng.gen() < neatConfig.mutateBiasProbability) {
      this.mutateBias(rng)
    }

    await this.mutateAdditional(rng)
  }

  protected async mutateAdditional(_rng: RNG): Promise<void> {}

  /** Move the bias of one hidden node or output. */
  protected mutateBias(rng: RNG): void {
    const size = this.config.neat().mutateBiasSize
    const nodes = [...this.hiddenNodes.values(), ...this.outputs.values()]
    const node = nodes[rng.genIntRange(0, nodes.length)]
    if (node != null) node.bias += (rng.gen() - 0.5) * 2 * size
  }

  /** How different two networks are. Links count for one half, and hidden nodes for the other. */
  distance(other: GenomeTypeOf<Ctx>): number {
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
    const thisNodeCount = this.hiddenNodes.size
    const otherNodeCount = other.hiddenNodes.size

    for (const [nodeKey, node] of this.hiddenNodes) {
      const node2 = other.hiddenNodes.get(nodeKey)
      if (node2 !== undefined) {
        nodeDistance += node.distance(node2)
        nodeMatchingCount++
      } else {
        nodeDifferences++
      }
    }

    nodeDifferences += otherNodeCount - nodeMatchingCount
    const nodeUnionSize = thisNodeCount + otherNodeCount - nodeMatchingCount

    const nodeDist =
      nodeUnionSize === 0 ? 0 : (nodeDifferences + nodeDistance) / nodeUnionSize

    return 0.5 * linkDist + 0.5 * nodeDist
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
    if (link.recurrent !== true) {
      this.connections.deleteWithKey(from, to, linkKey)
    }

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

    if (link.recurrent === true) {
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
    } else if (nodeKeyToType(from) === NodeType.Input) {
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
    const link2Options: LinkFactoryOptions = {
      from: link2Details[0],
      to: link2Details[1],
      weight: link.weight,
      innovation: link2Details[2],
    }
    if (link.recurrent === true) {
      link2Options.recurrent = true
    }
    const link2 = link.cloneWith(link2Options)
    if (link.recurrent === true) {
      this.insertLink(link1, false)
      this.insertLink(link2, true)
    } else {
      this.insertLink(link1, isSafe ?? shouldReuseExistingNode)
      this.insertLink(link2, isSafe ?? shouldReuseExistingNode)
    }
  }

  insertLink(link: LinkTypeOf<Ctx>, isSafe?: boolean): void {
    const linkKey = toLinkKey(link.from, link.to)
    if (link.recurrent === true) {
      this.links.set(linkKey, link)
      return
    }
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
    } else if (this.genomeOptions.allowRecurrentLinks === true) {
      link.recurrent = true
      this.links.set(linkKey, link)
    }
  }

  /** Move some of the weights. One of them always moves, so a small network changes as well. */
  mutateLinkWeight(rng: RNG): void {
    if (this.links.size === 0) {
      return
    }
    const { mutateLinkWeightShare, mutateLinkWeightSize } = this.config.neat()
    const always = rng.genIntRange(0, this.links.size)
    let i = 0
    for (const link of this.links.values()) {
      if (i++ === always || rng.gen() < mutateLinkWeightShare) {
        link.weight += (rng.gen() - 0.5) * 2 * mutateLinkWeightSize
        if (link.recurrent !== true) {
          this.connections.setEdge(link.from, link.to, link.weight)
        }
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
        await this.splitLink(link.from, link.to, newNodeKey, undefined, rng)
        break
      }
    }
  }

  async mutationAddLink(rng: RNG): Promise<void> {
    const allowRecurrent = this.genomeOptions.allowRecurrentLinks === true
    const numTargets = this.hiddenNodes.size + this.outputs.size

    if (
      (!allowRecurrent &&
        this.inputs.size === 0 &&
        this.hiddenNodes.size === 0) ||
      numTargets === 0
    ) {
      return
    }

    const sourcePools = allowRecurrent
      ? [this.inputs, this.hiddenNodes, this.outputs]
      : [this.inputs, this.hiddenNodes]

    // When recurrent links are allowed, count all outgoing links (feedforward + recurrent)
    let outgoingCounts: Map<NodeKey, number> | undefined
    if (allowRecurrent) {
      outgoingCounts = new Map<NodeKey, number>()
      for (const link of this.links.values()) {
        outgoingCounts.set(link.from, (outgoingCounts.get(link.from) ?? 0) + 1)
      }
    }

    // --- Source selection: two-pass weighted random, zero allocation ---
    // Pass 1: compute total weight
    let totalWeight = 0
    for (const nodes of sourcePools) {
      for (const [nodeKey] of nodes) {
        const edgeCount =
          outgoingCounts !== undefined
            ? (outgoingCounts.get(nodeKey) ?? 0)
            : this.connections.getTargetsLength(nodeKey)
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
    for (const nodes of sourcePools) {
      for (const [nodeKey, node] of nodes) {
        const edgeCount =
          outgoingCounts !== undefined
            ? (outgoingCounts.get(nodeKey) ?? 0)
            : this.connections.getTargetsLength(nodeKey)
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
      const isRecurrent = this.connections.createsCycle(sourceKey, targetKey)
      if (!isRecurrent || allowRecurrent) {
        await this.addRandomLink(sourceKey, targetKey, rng, isRecurrent)
        break
      }
    }
  }

  /** Give a new genome its first links. They go from the inputs straight to the outputs. */
  async connect(rng: RNG): Promise<void> {
    const { initialLinkProbability } = this.config.neat()
    for (const from of this.inputs.keys()) {
      for (const to of this.outputs.keys()) {
        if (
          rng.gen() < initialLinkProbability &&
          !this.links.has(toLinkKey(from, to))
        ) {
          await this.addRandomLink(from, to, rng)
        }
      }
    }
  }

  protected async addRandomLink(
    from: NodeKey,
    to: NodeKey,
    rng: RNG,
    recurrent?: boolean
  ): Promise<void> {
    const innovation = await this.state.neat().getConnectInnovation(from, to)
    const weight =
      (rng.gen() - 0.5) * 2 * this.config.neat().initialLinkWeightSize
    const linkFactoryOptions: LinkFactoryOptions = {
      from,
      to,
      weight,
      innovation,
    }
    if (recurrent === true) {
      linkFactoryOptions.recurrent = true
    }
    const link = this.createLink(
      linkFactoryOptions,
      this.config.link(),
      this.state.link()
    )
    this.insertLink(link, true)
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
        if (link.recurrent !== true) {
          this.connections.delete(link.from, link.to)
        }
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
        for (const [linkKey, link] of this.links) {
          if (link.from === nodeKey || link.to === nodeKey) {
            this.links.delete(linkKey)
          }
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
