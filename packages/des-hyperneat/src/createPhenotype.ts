import {
  Activation,
  type Connection,
  isActionEdge,
  type NodeKey,
  NodeType,
  nodeKeyToId,
  nodeKeyToType,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
  type LinkKey,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import {
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import {
  exploreSubstrate,
  limitWeight,
  LinkCollector,
  MAX_WEIGHT,
  paintLinks,
} from '@neat-evolution/es-hyperneat'
import { createExecutor, type StaticExecutor } from '@neat-evolution/executor'
import { POINT_SCALE, type Point } from '@neat-evolution/hyperneat'
import { CPPN_LEO_OUTPUT, CPPNOutput } from './cppn.ts'
import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import type { DESHyperNEATGenome } from './DESHyperNEATGenome.ts'
import type { DESHyperNEATLink } from './DESHyperNEATLink.ts'
import { parseNodes } from './developer/parseNodes.ts'

/** type NodePoint = [type: NodeType, id: number, x: number, y: number] */
type NodePointId = number
interface SubstratePointBucket {
  pointById: Map<number, Point>
  points: Point[]
}

type Exploration = [Point[][], Array<Connection<number, number>>]

export const createPhenotype: PhenotypeFactory<
  DESHyperNEATGenome,
  DESHyperNEATContext
> = (genome): Phenotype => {
  const initConfig = genome.genomeOptions.initConfig
  if (initConfig == null) {
    throw new Error('initConfig is required')
  }

  // from
  const r = POINT_SCALE
  const inputNodes = parseNodes(
    genome.genomeOptions.inputConfig,
    r,
    initConfig.inputs
  )
  const outputNodes = parseNodes(
    genome.genomeOptions.outputConfig,
    r,
    initConfig.outputs
  )

  const pointIdByX = new Map<number, Map<number, number>>()
  const pointById = new Map<number, Point>()
  let nextPointId = 0
  const getOrCreatePointId = (x: number, y: number): number => {
    let yMap = pointIdByX.get(x)
    if (yMap == null) {
      yMap = new Map<number, number>()
      pointIdByX.set(x, yMap)
    }
    const existing = yMap.get(y)
    if (existing != null) return existing
    const id = nextPointId
    nextPointId++
    yMap.set(y, id)
    pointById.set(id, [x, y])
    return id
  }
  const getOrCreatePointIdFromPoint = (point: Point): number => {
    return getOrCreatePointId(point[0], point[1])
  }

  const nodePointIndexByNode = new Map<NodeKey, Map<number, number>>()
  const pointIdByNodePointId = new Map<NodePointId, number>()
  const topologyNodeKeyByNodePointId = new Map<NodePointId, NodeKey>()
  let nextNodePointId = 0
  const getOrCreateNodePointId = (
    nodeKey: NodeKey,
    pointId: number
  ): NodePointId => {
    let pointIndex = nodePointIndexByNode.get(nodeKey)
    if (pointIndex == null) {
      pointIndex = new Map<number, number>()
      nodePointIndexByNode.set(nodeKey, pointIndex)
    }
    const existing = pointIndex.get(pointId)
    if (existing != null) return existing
    const id = nextNodePointId
    nextNodePointId++
    pointIndex.set(pointId, id)
    pointIdByNodePointId.set(id, pointId)
    topologyNodeKeyByNodePointId.set(id, nodeKey)
    return id
  }
  const getNodePointIdFromPoint = (
    nodeKey: NodeKey,
    point: Point
  ): NodePointId => {
    return getOrCreateNodePointId(nodeKey, getOrCreatePointIdFromPoint(point))
  }

  const flattenedInputIds = new Set<number>()
  for (let i = 0; i < inputNodes.length; i++) {
    const nodeKey = toNodeKey(NodeType.Input, i)
    for (const node of inputNodes[i] as Point[]) {
      flattenedInputIds.add(getNodePointIdFromPoint(nodeKey, node))
    }
  }

  const flattenedOutputIds = new Set<number>()
  const outputNodesHash: Array<Set<number>> = []
  for (let i = 0; i < outputNodes.length; i++) {
    const outputNodeKey = toNodeKey(NodeType.Output, i)
    const pointIds = new Set<number>()
    for (const node of outputNodes[i] as Point[]) {
      const pointId = getOrCreatePointIdFromPoint(node)
      flattenedOutputIds.add(getOrCreateNodePointId(outputNodeKey, pointId))
      pointIds.add(pointId)
    }
    outputNodesHash.push(pointIds)
  }
  if (
    flattenedInputIds.size < initConfig.inputs ||
    flattenedOutputIds.size < initConfig.outputs
  ) {
    throw new Error(
      'Two inputs or two outputs of one node have the same place. Give each its own place in `inputConfig` and `outputConfig`.'
    )
  }

  // Init assembled network
  const links = new LinkCollector()

  const nodeCPPNByNodeKey = new Map<NodeKey, StaticExecutor>()
  const getOrCreateNodeCPPN = (nodeKey: NodeKey): StaticExecutor => {
    let cppn = nodeCPPNByNodeKey.get(nodeKey)
    if (cppn == null) {
      cppn = createExecutor(
        createCPPNPhenotype(
          genome.getNodeCPPN(nodeKey) as CPPNGenome<CPPNGenomeOptions>
        )
      )
      nodeCPPNByNodeKey.set(nodeKey, cppn)
    }
    return cppn
  }

  const createLinkCPPNPhenotype = (
    sourceKey: NodeKey,
    targetKey: NodeKey
  ): Phenotype =>
    createCPPNPhenotype(
      genome.getLinkCPPN(sourceKey, targetKey) as CPPNGenome<CPPNGenomeOptions>
    )

  const createSubstratePointBucket = (): SubstratePointBucket => ({
    pointById: new Map<number, Point>(),
    points: [],
  })
  const addPointToBucket = (
    bucket: SubstratePointBucket,
    point: Point
  ): number => {
    const pointId = getOrCreatePointIdFromPoint(point)
    if (!bucket.pointById.has(pointId)) {
      bucket.pointById.set(pointId, point)
      bucket.points.push(point)
    }
    return pointId
  }

  // Init known nodes with the input and output nodes
  const substrateNodes = new Map<NodeKey, SubstratePointBucket>()
  for (const [i, nodes] of inputNodes.entries()) {
    const points = createSubstratePointBucket()
    for (const node of nodes) {
      addPointToBucket(points, node)
    }
    substrateNodes.set(toNodeKey(NodeType.Input, i), points)
  }
  for (const [i, nodes] of outputNodes.entries()) {
    const points = createSubstratePointBucket()
    for (const node of nodes) {
      addPointToBucket(points, node)
    }
    substrateNodes.set(toNodeKey(NodeType.Output, i), points)
  }
  // All hidden substrates are empty
  for (const nodeKey of genome.hiddenNodes.keys()) {
    substrateNodes.set(nodeKey, createSubstratePointBucket())
  }

  const useLeo = genome.genomeOptions.useLeo === true
  const leoThreshold = genome.genomeOptions.leoThreshold ?? 0
  const linkCPPNByKey = new Map<LinkKey, StaticExecutor>()
  const getOrCreateLinkCPPNExecutor = (
    sourceKey: NodeKey,
    targetKey: NodeKey,
    phenotype: Phenotype
  ): StaticExecutor => {
    const key = toLinkKey(sourceKey, targetKey)
    let exec = linkCPPNByKey.get(key)
    if (exec === undefined) {
      exec = createExecutor(phenotype)
      linkCPPNByKey.set(key, exec)
    }
    return exec
  }
  const shouldExpressLink = (
    exec: StaticExecutor,
    fromPointId: number,
    toPointId: number
  ): boolean => {
    const p0 = pointById.get(fromPointId)
    const p1 = pointById.get(toPointId)
    if (p0 === undefined || p1 === undefined) return false
    const x0 = p0[0] / r
    const y0 = p0[1] / r
    const x1 = p1[0] / r
    const y1 = p1[1] / r
    const leoVal = exec.forward([x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0)])[
      CPPN_LEO_OUTPUT
    ]
    return (
      leoVal !== undefined && Number.isFinite(leoVal) && leoVal > leoThreshold
    )
  }

  const order = genome.connections.sortTopologically()

  // The searches back from the outputs do not depend on the others, so they come first. They show
  // which layers can lead to an output. What the others find would only be removed again.
  const searchesFromOutputs = new Map<LinkKey, Exploration>()
  const usefulLayers = new Set<NodeKey>()
  for (const action of order.toReversed()) {
    if (!isActionEdge(action)) continue
    const [sourceKey, targetKey] = action
    if (nodeKeyToType(targetKey) === NodeType.Output) {
      const cppn = createLinkCPPNPhenotype(sourceKey, targetKey)
      const targets = outputNodes[nodeKeyToId(targetKey)] as Point[]
      const exploration: Exploration =
        nodeKeyToType(sourceKey) === NodeType.Input
          ? [
              [targets],
              paintLinks(
                inputNodes[nodeKeyToId(sourceKey)] as Point[],
                targets,
                cppn,
                CPPNOutput.Weight,
                getOrCreatePointIdFromPoint
              ),
            ]
          : exploreSubstrate(
              targets,
              [],
              cppn,
              CPPNOutput.Weight,
              1,
              true,
              genome.genomeOptions,
              getOrCreatePointIdFromPoint
            )
      searchesFromOutputs.set(toLinkKey(sourceKey, targetKey), exploration)
      // An output with inner layers is also searched for from the other side.
      const [, connections] = exploration
      if (connections.length > 0 || (genome.getDepth(targetKey) ?? 0) > 0) {
        usefulLayers.add(sourceKey)
      }
    } else if (usefulLayers.has(targetKey)) {
      usefulLayers.add(sourceKey)
    }
  }

  // Iterative network completion in topologically sorted order
  for (const action of order) {
    if (isActionEdge(action)) {
      const [sourceKey, targetKey] = action
      const targetType = nodeKeyToType(targetKey)
      const targetId = nodeKeyToId(targetKey)

      if (targetType === NodeType.Hidden && !usefulLayers.has(targetKey))
        continue

      let layers: Point[][]
      let connections: Array<Connection<number, number>>
      if (targetType === NodeType.Hidden) {
        const points = substrateNodes.get(sourceKey) as SubstratePointBucket
        ;[layers, connections] = exploreSubstrate(
          points.points,
          [],
          createLinkCPPNPhenotype(sourceKey, targetKey),
          CPPNOutput.Weight,
          1,
          false,
          genome.genomeOptions,
          getOrCreatePointIdFromPoint
        )
      } else if (targetType === NodeType.Output) {
        const [layersReverse, connectionsReverse] = searchesFromOutputs.get(
          toLinkKey(sourceKey, targetKey)
        ) as Exploration
        if ((genome.getDepth(targetKey) as number) > 0) {
          const points = substrateNodes.get(sourceKey) as SubstratePointBucket
          const [layersForward, connectionsForward] = exploreSubstrate(
            points.points,
            [],
            createLinkCPPNPhenotype(sourceKey, targetKey),
            CPPNOutput.Weight,
            1,
            false,
            genome.genomeOptions,
            getOrCreatePointIdFromPoint
          )
          const outputSet = outputNodesHash[targetId] as Set<number>
          const mergedLayers1: Point[] = []
          if (layersForward.length > 1) {
            for (const node of layersForward[1] as Point[]) {
              if (!outputSet.has(getOrCreatePointIdFromPoint(node))) {
                mergedLayers1.push(node)
              }
            }
          }
          if (layersReverse.length > 1) {
            for (const node of layersReverse[1] as Point[]) {
              mergedLayers1.push(node)
            }
          }
          const mergedConnections: Array<Connection<number, number>> = []
          for (const connection of connectionsForward) {
            if (!outputSet.has(connection[1])) {
              mergedConnections.push(connection)
            }
          }
          for (const connection of connectionsReverse) {
            mergedConnections.push(connection)
          }
          layers = [[], mergedLayers1]
          connections = mergedConnections
        } else {
          layers = layersReverse
          connections = connectionsReverse
        }
      } else {
        throw new Error('target is input substrate or unknown node type')
      }

      const linkKey = toLinkKey(sourceKey, targetKey)
      const desLink = genome.links.get(linkKey) as DESHyperNEATLink
      const weight = desLink.weight

      const nodes = substrateNodes.get(targetKey) as SubstratePointBucket
      if (layers[1] != null) {
        for (const node of layers[1]) {
          addPointToBucket(nodes, node)
        }
      }
      const linkLeoExec = useLeo
        ? getOrCreateLinkCPPNExecutor(
            sourceKey,
            targetKey,
            createLinkCPPNPhenotype(sourceKey, targetKey)
          )
        : undefined
      for (const [fromPointId, toPointId, edge] of connections) {
        if (
          linkLeoExec !== undefined &&
          !shouldExpressLink(linkLeoExec, fromPointId, toPointId)
        ) {
          continue
        }
        const fromId = getOrCreateNodePointId(sourceKey, fromPointId)
        const toId = getOrCreateNodePointId(targetKey, toPointId)
        links.add(fromId, toId, edge * MAX_WEIGHT * weight)
      }
    } else {
      const [nodeKey] = action
      const nodeType = nodeKeyToType(nodeKey)
      const nodeId = nodeKeyToId(nodeKey)

      const depth = genome.getDepth(nodeKey) as number
      const developsStructure =
        depth > 0 && (nodeType === NodeType.Output || usefulLayers.has(nodeKey))
      if (developsStructure) {
        const cppn = createCPPNPhenotype(
          genome.getNodeCPPN(nodeKey) as CPPNGenome<CPPNGenomeOptions>
        )
        let layers: Point[][]
        let connections: Array<Connection<number, number>>
        if (nodeType === NodeType.Input || nodeType === NodeType.Hidden) {
          const points = substrateNodes.get(nodeKey) as SubstratePointBucket
          ;[layers, connections] = exploreSubstrate(
            points.points,
            points.points,
            cppn,
            CPPNOutput.Weight,
            depth,
            false,
            genome.genomeOptions,
            getOrCreatePointIdFromPoint
          )
        } else if (nodeType === NodeType.Output) {
          ;[layers, connections] = exploreSubstrate(
            outputNodes[nodeId] as Point[],
            outputNodes[nodeId] as Point[],
            cppn,
            CPPNOutput.Weight,
            depth,
            true,
            genome.genomeOptions,
            getOrCreatePointIdFromPoint
          )
        } else {
          throw new Error('Unknown node type')
        }

        const nodes = substrateNodes.get(nodeKey) as SubstratePointBucket
        for (let i = 1; i < layers.length; i++) {
          const layer = layers[i] as Point[]
          for (const node of layer) {
            addPointToBucket(nodes, node)
          }
        }
        const nodeLeoExec = useLeo ? getOrCreateNodeCPPN(nodeKey) : undefined
        for (const [fromPointId, toPointId, edge] of connections) {
          if (
            nodeLeoExec !== undefined &&
            !shouldExpressLink(nodeLeoExec, fromPointId, toPointId)
          ) {
            continue
          }
          const fromId = getOrCreateNodePointId(nodeKey, fromPointId)
          const toId = getOrCreateNodePointId(nodeKey, toPointId)
          links.add(fromId, toId, edge * MAX_WEIGHT)
        }
      }
    }
  }

  const flattenedInputs = new Set<NodePointId>()
  for (const id of flattenedInputIds) {
    flattenedInputs.add(id)
  }
  const flattenedOutputs = new Set<NodePointId>()
  for (const id of flattenedOutputIds) {
    flattenedOutputs.add(id)
  }

  // Remove any node not on a path between input and output nodes
  const linkOrder = links.connect(flattenedInputs, flattenedOutputs)

  // Collect all hidden nodes, in all hidden substrates and I/O substrates
  const hiddenNodeIds: number[] = []
  for (const [nodeKey, node] of genome.hiddenNodes.entries()) {
    const points = substrateNodes.get(nodeKey) as SubstratePointBucket
    for (const point of points.points) {
      hiddenNodeIds.push(
        getNodePointIdFromPoint(toNodeKey(node.type, node.id), point)
      )
    }
  }
  for (const [nodeKey, node] of genome.inputs.entries()) {
    const points = substrateNodes.get(nodeKey) as SubstratePointBucket
    for (const point of points.points) {
      const nodePointId = getNodePointIdFromPoint(
        toNodeKey(node.type, node.id),
        point
      )
      if (!flattenedInputIds.has(nodePointId)) {
        hiddenNodeIds.push(nodePointId)
      }
    }
  }
  for (const [nodeKey, node] of genome.outputs.entries()) {
    const points = substrateNodes.get(nodeKey) as SubstratePointBucket
    for (const point of points.points) {
      const nodePointId = getNodePointIdFromPoint(
        toNodeKey(node.type, node.id),
        point
      )
      if (!flattenedOutputIds.has(nodePointId)) {
        hiddenNodeIds.push(nodePointId)
      }
    }
  }

  const flattenedHiddenNodes: NodePointId[] = []
  for (const nodeId of hiddenNodeIds) {
    if (!linkOrder.isRemoved(nodeId)) {
      flattenedHiddenNodes.push(nodeId)
    }
  }

  const nodes = [
    ...flattenedInputs,
    ...flattenedHiddenNodes,
    ...flattenedOutputs,
  ]

  const firstOutputId = nodes.length - flattenedOutputs.size
  const inputs = Array.from({ length: flattenedInputs.size }, (_, i) => i)
  const outputs = Array.from(
    { length: flattenedOutputs.size },
    (_, i) => i + firstOutputId
  )

  const nodeMapping = new Int32Array(nextNodePointId)
  for (const [i, node] of nodes.entries()) nodeMapping[node] = i

  // Map topologically sorted order to neural network actions.
  const actions: PhenotypeAction[] = []
  const outputActivation = genome.genomeOptions.outputActivation
  const groupedOutputActivation = typeof outputActivation !== 'string'

  linkOrder.forEachStep(
    (nodePointId) => {
      const index = nodeMapping[nodePointId] as number
      const isInput = flattenedInputIds.has(nodePointId)
      let bias = 0
      if (!isInput) {
        const topologyNodeKey = topologyNodeKeyByNodePointId.get(nodePointId)
        const pointId = pointIdByNodePointId.get(nodePointId)
        const point = pointId === undefined ? undefined : pointById.get(pointId)
        if (topologyNodeKey === undefined || point === undefined) {
          throw new Error(
            `Missing DES node-bias owner for substrate node ${nodePointId}`
          )
        }
        const x = point[0] / r
        const y = point[1] / r
        const painted = getOrCreateNodeCPPN(topologyNodeKey).forward([
          0,
          0,
          x,
          y,
          Math.hypot(x, y),
        ])[CPPNOutput.Bias] as number
        bias =
          limitWeight(painted) * MAX_WEIGHT +
          (genome.getNodeByKey(topologyNodeKey)?.bias ?? 0)
      }
      let activation = genome.genomeOptions.hiddenActivation
      if (isInput) {
        activation = Activation.None // The network reads its inputs as they are.
      } else if (index >= firstOutputId) {
        activation = resolveOutputActivation(
          outputActivation,
          index - firstOutputId
        )
      }
      actions.push([PhenotypeActionType.Activation, index, bias, activation])
    },
    (from, to, weight) => {
      actions.push([
        PhenotypeActionType.Link,
        nodeMapping[from] as number,
        nodeMapping[to] as number,
        weight,
      ])
    }
  )

  return {
    length: nodes.length,
    inputs,
    outputs,
    actions,
    ...(!groupedOutputActivation
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            outputActivation,
            outputs.length
          ),
        }),
  }
}
