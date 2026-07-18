import {
  type Connection,
  Connections,
  createGenomeUpdate,
  indirectGenomeParameterOwnership,
  inferenceOnlyPhenotypeParameterOwnership,
  isActionEdge,
  type LinkCoord,
  type LinkKey,
  type NodeCoord,
  type NodeKey,
  NodeType,
  nodeKeyToId,
  nodeKeyToType,
  normalizeOwnedGradients,
  type OwnedGradient,
  type OwnedParameterValue,
  ownedParameterContentSignature,
  ownedParameterKey,
  ownedParameterValuesFromActions,
  type ParameterOwnerId,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  parameterOwnerKey,
  phenotypeStructuralSignature,
  resolveOutputActivation,
  resolveOutputActivationGroups,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import {
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import {
  type ESHyperNEATGenomeOptions,
  exploreSubstrate,
} from '@neat-evolution/es-hyperneat'
import {
  createExecutor,
  createTrainableExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import { applyGenomeUpdate } from './applyGenomeUpdate.js'
import type { DESHyperNEATContext } from './DESHyperNEATContext.js'
import type { DESHyperNEATGenome } from './DESHyperNEATGenome.js'
import type { DESHyperNEATLink } from './DESHyperNEATLink.js'
import { parseNodes } from './developer/parseNodes.js'

/** type NodePoint = [type: NodeType, id: number, x: number, y: number] */
type NodePointId = number
interface SubstratePointBucket {
  pointById: Map<number, Point>
  points: Point[]
}

export const createPhenotype: PhenotypeFactory<
  DESHyperNEATGenome,
  DESHyperNEATContext
> = (genome): Phenotype => {
  const initConfig = genome.genomeOptions.initConfig
  if (initConfig == null) {
    throw new Error('initConfig is required')
  }

  // from
  const r = genome.genomeOptions.resolution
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

  const useBias = genome.genomeOptions.useBias === true
  const enableBackprop = genome.genomeOptions.enableBackprop === true
  const cppnLearningRateScale = genome.genomeOptions.cppnLearningRate ?? 1
  if (!Number.isFinite(cppnLearningRateScale) || cppnLearningRateScale < 0) {
    throw new RangeError('cppnLearningRate must be finite and non-negative')
  }
  const needsCoordinateMetadata = enableBackprop || useBias

  const pointIdByX = new Map<number, Map<number, number>>()
  const pointById = needsCoordinateMetadata
    ? new Map<number, Point>()
    : undefined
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
    pointById?.set(id, [x, y])
    return id
  }
  const getOrCreatePointIdFromPoint = (point: Point): number => {
    return getOrCreatePointId(point[0], point[1])
  }

  const nodePointIndexByNode = new Map<NodeKey, Map<number, number>>()
  const pointIdByNodePointId = needsCoordinateMetadata
    ? new Map<NodePointId, number>()
    : undefined
  const topologyNodeKeyByNodePointId = needsCoordinateMetadata
    ? new Map<NodePointId, NodeKey>()
    : undefined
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
    pointIdByNodePointId?.set(id, pointId)
    topologyNodeKeyByNodePointId?.set(id, nodeKey)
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

  // Let the genome prepare to provide cppns and depth
  // deprecated genome.initDESGenome()

  // Init assembled network
  const assembledConnections = new Connections<NodePointId, number>()

  // Provenance tracking for per-sub-CPPN gradient routing (backprop only)
  const subCPPNPhenotypes = enableBackprop
    ? new Map<number, Phenotype>()
    : undefined
  const subCPPNOwners = enableBackprop
    ? new Map<number, ParameterOwnerId>()
    : undefined
  let nextSubCPPNKey = 0

  interface ConnectionProv {
    subCPPNKey: number
    sourceType: 'link' | 'node'
    rawOutput: number
    linkWeight?: number
    topologyFromNodeKey?: NodeKey
    topologyToNodeKey?: NodeKey
  }
  const connectionProvenance = enableBackprop
    ? new Map<string, ConnectionProv>()
    : undefined
  const nodeCPPNSourceByNodeKey = useBias
    ? new Map<
        NodeKey,
        {
          subCPPNKey: number
          executor: ReturnType<typeof createExecutor>
        }
      >()
    : undefined

  const getOrCreateNodeCPPNSource = (nodeKey: NodeKey) => {
    const existing = nodeCPPNSourceByNodeKey?.get(nodeKey)
    if (existing != null) return existing
    const phenotype = createCPPNPhenotype(
      genome.getNodeCPPN(nodeKey) as CPPNGenome<CPPNGenomeOptions>
    )
    const subCPPNKey = subCPPNPhenotypes == null ? -1 : nextSubCPPNKey++
    if (subCPPNPhenotypes != null) {
      subCPPNPhenotypes.set(subCPPNKey, phenotype)
      subCPPNOwners?.set(subCPPNKey, {
        kind: 'des-node-cppn',
        nodeKey,
      })
    }
    const source = {
      subCPPNKey,
      executor: createExecutor(phenotype),
    }
    nodeCPPNSourceByNodeKey?.set(nodeKey, source)
    return source
  }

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

  // Iterative network completion in topologically sorted order
  const order = genome.connections.sortTopologically()
  for (const action of order) {
    if (isActionEdge(action)) {
      const [sourceKey, targetKey] = action
      const targetType = nodeKeyToType(targetKey)
      const targetId = nodeKeyToId(targetKey)

      const linkCPPNPhenotype = createCPPNPhenotype(
        genome.getLinkCPPN(
          sourceKey,
          targetKey
        ) as CPPNGenome<CPPNGenomeOptions>
      )
      const subKey = subCPPNPhenotypes == null ? -1 : nextSubCPPNKey++
      if (subCPPNPhenotypes != null) {
        subCPPNPhenotypes.set(subKey, linkCPPNPhenotype)
        subCPPNOwners?.set(subKey, {
          kind: 'des-link-cppn',
          fromNodeKey: sourceKey,
          toNodeKey: targetKey,
        })
      }
      const cppn = createExecutor(linkCPPNPhenotype)

      let layers: Point[][]
      let connections: Array<Connection<number, number>>
      if (targetType === NodeType.Hidden) {
        const points = substrateNodes.get(sourceKey) as SubstratePointBucket
        ;[layers, connections] = exploreSubstrate(
          points.points,
          [],
          cppn,
          1,
          false,
          true,
          genome.genomeOptions as ESHyperNEATGenomeOptions,
          getOrCreatePointIdFromPoint
        )
      } else if (targetType === NodeType.Output) {
        const [layersReverse, connectionsReverse] = exploreSubstrate(
          outputNodes[targetId] as Point[],
          [],
          cppn,
          1,
          true,
          true,
          genome.genomeOptions as ESHyperNEATGenomeOptions,
          getOrCreatePointIdFromPoint
        )
        if ((genome.getDepth(targetKey) as number) > 0) {
          const points = substrateNodes.get(sourceKey) as SubstratePointBucket
          const [layersForward, connectionsForward] = exploreSubstrate(
            points.points,
            [],
            cppn,
            1,
            false,
            true,
            genome.genomeOptions as ESHyperNEATGenomeOptions,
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
      for (const [fromPointId, toPointId, edge] of connections) {
        const fromId = getOrCreateNodePointId(sourceKey, fromPointId)
        const toId = getOrCreateNodePointId(targetKey, toPointId)
        assembledConnections.add(fromId, toId, edge * weight, true)
        if (connectionProvenance != null) {
          connectionProvenance.set(`${fromId}:${toId}`, {
            subCPPNKey: subKey,
            sourceType: 'link',
            rawOutput: edge,
            linkWeight: weight,
            topologyFromNodeKey: sourceKey,
            topologyToNodeKey: targetKey,
          })
        }
      }
    } else {
      const [nodeKey] = action
      const nodeType = nodeKeyToType(nodeKey)
      const nodeId = nodeKeyToId(nodeKey)

      const depth = genome.getDepth(nodeKey) as number
      const developsStructure = depth > 0
      const ownsDevelopedBias =
        useBias && (nodeType !== NodeType.Input || developsStructure)
      if (developsStructure || ownsDevelopedBias) {
        const source = getOrCreateNodeCPPNSource(nodeKey)
        const nodeSubKey = source.subCPPNKey
        const cppn = source.executor

        if (developsStructure) {
          let layers: Point[][]
          let connections: Array<Connection<number, number>>
          if (nodeType === NodeType.Input || nodeType === NodeType.Hidden) {
            const points = substrateNodes.get(nodeKey) as SubstratePointBucket
            ;[layers, connections] = exploreSubstrate(
              points.points,
              [],
              cppn,
              depth,
              false,
              false,
              genome.genomeOptions as ESHyperNEATGenomeOptions,
              getOrCreatePointIdFromPoint
            )
          } else if (nodeType === NodeType.Output) {
            ;[layers, connections] = exploreSubstrate(
              outputNodes[nodeId] as Point[],
              [],
              cppn,
              depth,
              true,
              false,
              genome.genomeOptions as ESHyperNEATGenomeOptions,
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
          for (const [fromPointId, toPointId, edge] of connections) {
            const fromId = getOrCreateNodePointId(nodeKey, fromPointId)
            const toId = getOrCreateNodePointId(nodeKey, toPointId)
            assembledConnections.add(fromId, toId, edge, true)
            if (connectionProvenance != null) {
              connectionProvenance.set(`${fromId}:${toId}`, {
                subCPPNKey: nodeSubKey,
                sourceType: 'node',
                rawOutput: edge,
              })
            }
          }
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
  const pruned = assembledConnections.prune(
    flattenedInputs,
    flattenedOutputs,
    true
  )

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
    if (!pruned.has(nodeId)) {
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

  const nodeMapping = new Map<NodePointId, number>()
  for (let i = 0; i < nodes.length; i++) {
    nodeMapping.set(nodes[i] as NodePointId, i)
  }

  // Map topologically sorted order to neural network actions.
  // Track coordinates for CPPN gradient chaining (backprop only).
  const actions: PhenotypeAction[] = []
  const linkCoords: LinkCoord[] | undefined = enableBackprop ? [] : undefined
  const nodeCoords: NodeCoord[] | undefined = enableBackprop ? [] : undefined
  const inverseR = needsCoordinateMetadata ? 1 / r : 0
  const outputActivation = genome.genomeOptions.outputActivation
  const groupedOutputActivation = typeof outputActivation !== 'string'
  const sortedActions = assembledConnections.sortTopologically()

  for (const action of sortedActions) {
    if (isActionEdge(action)) {
      const [from, to, weight] = action
      // Coordinate tracking (backprop only)
      if (linkCoords != null) {
        const fromPointId = pointIdByNodePointId?.get(from)
        const toPointId = pointIdByNodePointId?.get(to)
        if (fromPointId !== undefined && toPointId !== undefined) {
          const fromPoint = pointById?.get(fromPointId)
          const toPoint = pointById?.get(toPointId)
          if (fromPoint !== undefined && toPoint !== undefined) {
            const prov = connectionProvenance?.get(`${from}:${to}`)
            const coord: LinkCoord = {
              actionIndex: actions.length,
              x0: fromPoint[0] * inverseR,
              y0: fromPoint[1] * inverseR,
              x1: toPoint[0] * inverseR,
              y1: toPoint[1] * inverseR,
            }
            if (prov != null) {
              coord.sourceKey = prov.subCPPNKey
              coord.sourceType = prov.sourceType
              coord.subCPPNOutput = prov.rawOutput
              if (prov.linkWeight !== undefined) {
                coord.linkWeight = prov.linkWeight
              }
              if (prov.topologyFromNodeKey !== undefined) {
                coord.topologyFromNodeKey = prov.topologyFromNodeKey
              }
              if (prov.topologyToNodeKey !== undefined) {
                coord.topologyToNodeKey = prov.topologyToNodeKey
              }
            }
            linkCoords.push(coord)
          }
        }
      }
      actions.push([
        PhenotypeActionType.Link,
        nodeMapping.get(from) as number,
        nodeMapping.get(to) as number,
        weight,
      ])
    } else {
      const [nodePointId] = action
      const index = nodeMapping.get(nodePointId) as number
      let bias = 0
      if (useBias && !flattenedInputIds.has(nodePointId)) {
        const topologyNodeKey = topologyNodeKeyByNodePointId?.get(nodePointId)
        const pointId = pointIdByNodePointId?.get(nodePointId)
        const point =
          pointId === undefined ? undefined : pointById?.get(pointId)
        const biasSource =
          topologyNodeKey === undefined
            ? undefined
            : getOrCreateNodeCPPNSource(topologyNodeKey)
        if (
          topologyNodeKey === undefined ||
          point === undefined ||
          biasSource === undefined
        ) {
          throw new Error(
            `Missing DES node-bias owner for substrate node ${nodePointId}`
          )
        }
        const normalizedX = point[0] * inverseR
        const normalizedY = point[1] * inverseR
        const cppnBias = biasSource.executor.forward([
          0.0,
          0.0,
          normalizedX,
          normalizedY,
        ])[1] as number
        bias = cppnBias + (genome.getNodeByKey(topologyNodeKey)?.bias ?? 0)
        if (nodeCoords != null) {
          nodeCoords.push({
            actionIndex: actions.length,
            x: normalizedX,
            y: normalizedY,
            sourceKey: biasSource.subCPPNKey,
            sourceType: 'node',
            targetNodeKey: topologyNodeKey,
          })
        }
      }
      actions.push([
        PhenotypeActionType.Activation,
        index,
        bias,
        index < firstOutputId
          ? genome.genomeOptions.hiddenActivation
          : groupedOutputActivation
            ? resolveOutputActivation(outputActivation, index - firstOutputId)
            : outputActivation,
      ])
    }
  }

  const result: Phenotype = {
    length: nodeMapping.size,
    inputs,
    outputs,
    actions,
    parameterOwnership: enableBackprop
      ? indirectGenomeParameterOwnership(
          '@neat-evolution/des-hyperneat',
          genome.revision
        )
      : inferenceOnlyPhenotypeParameterOwnership(
          'DES-HyperNEAT requires enableBackprop for generator ownership metadata'
        ),
    ...(!groupedOutputActivation
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            outputActivation,
            outputs.length
          ),
        }),
    trainableBiases: useBias,
  }

  // Backprop infrastructure — only when enableBackprop is true
  if (
    enableBackprop &&
    linkCoords != null &&
    nodeCoords != null &&
    subCPPNPhenotypes != null
  ) {
    result.coordinateMap = { linkCoords, nodeCoords }

    const subCPPNExecutors = new Map<number, TrainableExecutor>()
    const getSubCPPNExecutor = (key: number): TrainableExecutor => {
      let executor = subCPPNExecutors.get(key)
      if (executor == null) {
        const phenotype = subCPPNPhenotypes.get(key)
        if (phenotype == null) {
          throw new Error(`Sub-CPPN phenotype not found for key ${key}`)
        }
        executor = createTrainableExecutor(phenotype)
        subCPPNExecutors.set(key, executor)
      }
      return executor
    }

    interface TopologyLinkState {
      fromNodeKey: NodeKey
      toNodeKey: NodeKey
      original: number
      current: number
    }
    interface TopologyNodeBiasState {
      original: number
      current: number
    }
    const topologyLinkStates = new Map<LinkKey, TopologyLinkState>()
    const topologyNodeBiasStates = new Map<NodeKey, TopologyNodeBiasState>()
    const linkError = new Float64Array(2)
    const nodeError = new Float64Array(2)
    const coordinateInputs = new Float64Array(4)
    const subCPPNOutputs = new Float64Array(2)
    const activeSubCPPNKeys = new Set<number>()
    const topologyLinkGradients = new Map<LinkKey, number>()
    const topologyNodeBiasGradients = new Map<NodeKey, number>()
    const activeOwnerKeys = new Set<string>()
    let numericRefreshCount = 0
    let numericRefreshCacheHitCount = 0
    let zeroGradientUpdateCount = 0
    let zeroDisplacementUpdateCount = 0
    let numericRefreshTimeMs = 0
    let generatorVersion = 0
    let materializedVersion = 0

    const getTopologyLinkState = (coord: LinkCoord): TopologyLinkState => {
      if (
        coord.topologyFromNodeKey == null ||
        coord.topologyToNodeKey == null
      ) {
        throw new Error('Missing DES topology-link provenance')
      }
      const key = toLinkKey(coord.topologyFromNodeKey, coord.topologyToNodeKey)
      let state = topologyLinkStates.get(key)
      if (state == null) {
        const weight = coord.linkWeight ?? 0
        state = {
          fromNodeKey: coord.topologyFromNodeKey,
          toNodeKey: coord.topologyToNodeKey,
          original: weight,
          current: weight,
        }
        topologyLinkStates.set(key, state)
      }
      return state
    }

    const getTopologyNodeBiasState = (
      nodeKey: NodeKey
    ): TopologyNodeBiasState => {
      let state = topologyNodeBiasStates.get(nodeKey)
      if (state == null) {
        const bias = genome.getNodeByKey(nodeKey)?.bias ?? 0
        state = { original: bias, current: bias }
        topologyNodeBiasStates.set(nodeKey, state)
      }
      return state
    }

    const getCurrentTopologyLinkWeight = (coord: LinkCoord): number => {
      if (
        coord.topologyFromNodeKey == null ||
        coord.topologyToNodeKey == null
      ) {
        throw new Error('Missing DES topology-link provenance')
      }
      return (
        topologyLinkStates.get(
          toLinkKey(coord.topologyFromNodeKey, coord.topologyToNodeKey)
        )?.current ??
        coord.linkWeight ??
        0
      )
    }

    const getCurrentTopologyNodeBias = (nodeKey: NodeKey): number =>
      topologyNodeBiasStates.get(nodeKey)?.current ??
      genome.getNodeByKey(nodeKey)?.bias ??
      0

    const collectOwnedParameters = (): OwnedParameterValue[] => {
      const parameters: OwnedParameterValue[] = []
      for (const [key, phenotype] of subCPPNPhenotypes) {
        const ownerId = subCPPNOwners?.get(key)
        if (ownerId == null) {
          throw new Error(`Missing DES sub-CPPN owner for key ${key}`)
        }
        const ownership = phenotype.parameterOwnership
        if (ownership.kind !== 'direct') {
          throw new Error(`DES sub-CPPN ${key} does not expose parameter IDs`)
        }
        const executor = subCPPNExecutors.get(key)
        const currentActions =
          executor?.getParameterActions() ?? phenotype.actions
        parameters.push(
          ...ownedParameterValuesFromActions(
            currentActions,
            ownerId,
            ownership.parameterIds
          )
        )
      }

      for (const link of genome.links.values()) {
        parameters.push({
          ownerId: {
            kind: 'des-topology-link',
            fromNodeKey: link.from,
            toNodeKey: link.to,
          },
          parameterId: { kind: 'owner-scalar', name: 'weight' },
          value:
            topologyLinkStates.get(toLinkKey(link.from, link.to))?.current ??
            link.weight,
        })
      }

      if (useBias) {
        for (const nodes of [
          genome.inputs,
          genome.hiddenNodes,
          genome.outputs,
        ]) {
          for (const [nodeKey, node] of nodes) {
            const depth = genome.getDepth(nodeKey)
            const ownsBias =
              nodeKeyToType(nodeKey) !== NodeType.Input ||
              (depth != null && depth > 0)
            if (!ownsBias) continue
            parameters.push({
              ownerId: { kind: 'des-topology-node', nodeKey },
              parameterId: { kind: 'owner-scalar', name: 'bias' },
              value: topologyNodeBiasStates.get(nodeKey)?.current ?? node.bias,
            })
          }
        }
      }
      return parameters
    }

    if (result.parameterOwnership.kind !== 'indirect') {
      throw new Error('Expected DES indirect parameter ownership')
    }
    const initialOwnedParameters = collectOwnedParameters()
    const sourceParameterContentSignature = ownedParameterContentSignature(
      initialOwnedParameters
    )
    const totalOwnerCount = new Set(
      initialOwnedParameters.map(({ ownerId }) => parameterOwnerKey(ownerId))
    ).size
    const ownedParameterCount = initialOwnedParameters.length
    const createDESGenomeUpdate = () =>
      createGenomeUpdate({
        algorithm: '@neat-evolution/des-hyperneat',
        sourceRevision: genome.revision,
        structuralSignature: phenotypeStructuralSignature(result),
        parameters: collectOwnedParameters(),
        sourceParameterContentSignature,
      })
    const subCPPNKeyByOwner = new Map<string, number>()
    for (const [key, ownerId] of subCPPNOwners ?? []) {
      const ownerKey = parameterOwnerKey(ownerId)
      if (subCPPNKeyByOwner.has(ownerKey)) {
        throw new Error(`Duplicate DES sub-CPPN owner ${ownerKey}`)
      }
      subCPPNKeyByOwner.set(ownerKey, key)
    }
    let currentSynchronizedActions = actions
    let proposalActions = actions.map(
      (action) => [...action] as PhenotypeAction
    )

    const reduceGradients = (gradients: Float64Array): OwnedGradient[] => {
      let hasOwnedGradient = false
      for (const coord of linkCoords) {
        if (
          coord.sourceKey != null &&
          (gradients[coord.actionIndex] ?? 0) !== 0
        ) {
          hasOwnedGradient = true
          break
        }
      }
      if (!hasOwnedGradient) {
        for (const coord of nodeCoords) {
          if (
            coord.sourceKey != null &&
            (gradients[coord.actionIndex] ?? 0) !== 0
          ) {
            hasOwnedGradient = true
            break
          }
        }
      }
      if (!hasOwnedGradient) {
        for (const executor of subCPPNExecutors.values()) {
          executor.zeroGradients()
        }
        return []
      }

      for (const executor of subCPPNExecutors.values()) {
        executor.zeroGradients()
      }
      activeSubCPPNKeys.clear()
      topologyLinkGradients.clear()
      topologyNodeBiasGradients.clear()

      for (const coord of linkCoords) {
        const gradient = gradients[coord.actionIndex] ?? 0
        if (gradient === 0 || coord.sourceKey == null) continue

        const executor = getSubCPPNExecutor(coord.sourceKey)
        coordinateInputs[0] = coord.x0
        coordinateInputs[1] = coord.y0
        coordinateInputs[2] = coord.x1
        coordinateInputs[3] = coord.y1
        const output =
          executor.forwardInto?.(coordinateInputs, subCPPNOutputs) ??
          executor.forward(coordinateInputs)
        const rawOutput = output[0] as number
        activeSubCPPNKeys.add(coord.sourceKey)
        linkError[0] =
          coord.sourceType === 'link'
            ? gradient * getTopologyLinkState(coord).current
            : gradient
        linkError[1] = 0
        executor.accumulateBackward(linkError)

        if (coord.sourceType === 'link') {
          const state = getTopologyLinkState(coord)
          const key = toLinkKey(state.fromNodeKey, state.toNodeKey)
          topologyLinkGradients.set(
            key,
            (topologyLinkGradients.get(key) ?? 0) + gradient * rawOutput
          )
        }
      }

      for (const coord of nodeCoords) {
        const gradient = gradients[coord.actionIndex] ?? 0
        if (gradient === 0 || coord.sourceKey == null) continue

        const executor = getSubCPPNExecutor(coord.sourceKey)
        coordinateInputs[0] = 0
        coordinateInputs[1] = 0
        coordinateInputs[2] = coord.x
        coordinateInputs[3] = coord.y
        executor.forwardInPlace?.(coordinateInputs)
        activeSubCPPNKeys.add(coord.sourceKey)
        nodeError[0] = 0
        nodeError[1] = gradient
        executor.accumulateBackward(nodeError)

        if (coord.targetNodeKey != null) {
          topologyNodeBiasGradients.set(
            coord.targetNodeKey,
            (topologyNodeBiasGradients.get(coord.targetNodeKey) ?? 0) + gradient
          )
        }
      }

      const proposedOwnedGradients: OwnedGradient[] = []
      for (const key of activeSubCPPNKeys) {
        const ownerId = subCPPNOwners?.get(key)
        if (ownerId == null) {
          throw new Error(`Missing DES sub-CPPN owner for key ${key}`)
        }
        for (const { parameterId, value } of getSubCPPNExecutor(
          key
        ).getOwnedGradients()) {
          proposedOwnedGradients.push({ ownerId, parameterId, value })
        }
      }
      for (const [key, value] of topologyLinkGradients) {
        const state = topologyLinkStates.get(key)
        if (state == null) {
          throw new Error(`Missing DES topology-link state for key ${key}`)
        }
        proposedOwnedGradients.push({
          ownerId: {
            kind: 'des-topology-link',
            fromNodeKey: state.fromNodeKey,
            toNodeKey: state.toNodeKey,
          },
          parameterId: { kind: 'owner-scalar', name: 'weight' },
          value,
        })
      }
      for (const [nodeKey, value] of topologyNodeBiasGradients) {
        proposedOwnedGradients.push({
          ownerId: { kind: 'des-topology-node', nodeKey },
          parameterId: { kind: 'owner-scalar', name: 'bias' },
          value,
        })
      }
      return normalizeOwnedGradients(proposedOwnedGradients)
    }

    const applyOwnedGradients = (
      gradients: readonly OwnedGradient[],
      learningRate: number
    ): PhenotypeAction[] => {
      const normalizedOwnedGradients = normalizeOwnedGradients(gradients)
      activeSubCPPNKeys.clear()
      topologyLinkGradients.clear()
      topologyNodeBiasGradients.clear()
      const subCPPNGradients = new Map<number, OwnedGradient[]>()

      for (const gradient of normalizedOwnedGradients) {
        const subCPPNKey = subCPPNKeyByOwner.get(
          parameterOwnerKey(gradient.ownerId)
        )
        if (subCPPNKey != null) {
          const phenotype = subCPPNPhenotypes.get(subCPPNKey)
          if (phenotype?.parameterOwnership.kind !== 'direct') {
            throw new Error(
              `DES sub-CPPN ${subCPPNKey} does not expose direct ownership`
            )
          }
          let owned = subCPPNGradients.get(subCPPNKey)
          if (owned == null) {
            owned = []
            subCPPNGradients.set(subCPPNKey, owned)
          }
          owned.push({
            ownerId: phenotype.parameterOwnership.ownerId,
            parameterId: gradient.parameterId,
            value: gradient.value,
          })
          if (gradient.value !== 0) {
            activeSubCPPNKeys.add(subCPPNKey)
            activeOwnerKeys.add(parameterOwnerKey(gradient.ownerId))
          }
          continue
        }

        if (gradient.ownerId.kind === 'des-topology-link') {
          if (
            gradient.parameterId.kind !== 'owner-scalar' ||
            gradient.parameterId.name !== 'weight'
          ) {
            throw new Error(
              `DES topology-link owner requires an owner-scalar weight`
            )
          }
          const linkKey = toLinkKey(
            gradient.ownerId.fromNodeKey,
            gradient.ownerId.toNodeKey
          )
          const link = genome.links.get(linkKey)
          if (link == null) {
            throw new Error(
              `Unknown DES topology-link owner ${parameterOwnerKey(gradient.ownerId)}`
            )
          }
          if (!topologyLinkStates.has(linkKey)) {
            topologyLinkStates.set(linkKey, {
              fromNodeKey: link.from,
              toNodeKey: link.to,
              original: link.weight,
              current: link.weight,
            })
          }
          if (gradient.value !== 0) {
            topologyLinkGradients.set(linkKey, gradient.value)
            const key = subCPPNKeyByOwner.get(
              parameterOwnerKey({
                kind: 'des-link-cppn',
                fromNodeKey: link.from,
                toNodeKey: link.to,
              })
            )
            if (key == null) {
              throw new Error(`Missing DES link CPPN for topology link`)
            }
            activeOwnerKeys.add(parameterOwnerKey(gradient.ownerId))
            activeSubCPPNKeys.add(key)
          }
          continue
        }

        if (gradient.ownerId.kind === 'des-topology-node') {
          if (
            gradient.parameterId.kind !== 'owner-scalar' ||
            gradient.parameterId.name !== 'bias'
          ) {
            throw new Error(
              `DES topology-node owner requires an owner-scalar bias`
            )
          }
          const node = genome.getNodeByKey(gradient.ownerId.nodeKey)
          const depth = genome.getDepth(gradient.ownerId.nodeKey)
          const ownsBias =
            node != null &&
            useBias &&
            (node.type !== NodeType.Input || (depth != null && depth > 0))
          if (!ownsBias) {
            throw new Error(
              `Unknown DES topology-node owner ${parameterOwnerKey(gradient.ownerId)}`
            )
          }
          getTopologyNodeBiasState(gradient.ownerId.nodeKey)
          if (gradient.value !== 0) {
            topologyNodeBiasGradients.set(
              gradient.ownerId.nodeKey,
              gradient.value
            )
            const key = subCPPNKeyByOwner.get(
              parameterOwnerKey({
                kind: 'des-node-cppn',
                nodeKey: gradient.ownerId.nodeKey,
              })
            )
            if (key == null) {
              throw new Error(`Missing DES node CPPN for topology node`)
            }
            activeOwnerKeys.add(parameterOwnerKey(gradient.ownerId))
            activeSubCPPNKeys.add(key)
          }
          continue
        }

        throw new Error(
          `Unknown DES parameter owner ${parameterOwnerKey(gradient.ownerId)}`
        )
      }

      for (const [key, owned] of subCPPNGradients) {
        getSubCPPNExecutor(key).applyOwnedGradients(owned, 0)
      }

      if (activeSubCPPNKeys.size === 0) {
        zeroGradientUpdateCount++
        numericRefreshCacheHitCount++
        return currentSynchronizedActions
      }

      const scaledLearningRate = learningRate * cppnLearningRateScale
      const parameterSnapshots = new Map<
        number,
        ReturnType<NonNullable<TrainableExecutor['createParameterSnapshot']>>
      >()
      for (const key of activeSubCPPNKeys) {
        const executor = getSubCPPNExecutor(key)
        const snapshot = executor.createParameterSnapshot?.()
        if (snapshot == null || executor.restoreParameterSnapshot == null) {
          throw new Error(
            'DES sub-CPPN training requires transactional parameter snapshots'
          )
        }
        parameterSnapshots.set(key, snapshot)
      }
      const linkStateSnapshot = new Map(
        Array.from(topologyLinkStates, ([key, state]) => [key, state.current])
      )
      const nodeStateSnapshot = new Map(
        Array.from(topologyNodeBiasStates, ([key, state]) => [
          key,
          state.current,
        ])
      )
      const restoreProposal = (): void => {
        for (const [key, snapshot] of parameterSnapshots) {
          getSubCPPNExecutor(key).restoreParameterSnapshot?.(snapshot)
        }
        restoreScalarStates(topologyLinkStates, linkStateSnapshot)
        restoreScalarStates(topologyNodeBiasStates, nodeStateSnapshot)
      }
      try {
        for (const key of activeSubCPPNKeys) {
          const owned = subCPPNGradients.get(key)
          if (owned != null) {
            getSubCPPNExecutor(key).applyOwnedGradients(
              owned,
              scaledLearningRate
            )
          }
        }
        for (const [key, gradient] of topologyLinkGradients) {
          const state = topologyLinkStates.get(key)
          if (state != null) state.current -= scaledLearningRate * gradient
        }
        for (const [nodeKey, gradient] of topologyNodeBiasGradients) {
          getTopologyNodeBiasState(nodeKey).current -=
            scaledLearningRate * gradient
        }

        let displaced = false
        for (const [key, snapshot] of parameterSnapshots) {
          const current = getSubCPPNExecutor(key).createParameterSnapshot?.()
          if (current != null && !parameterSnapshotsEqual(snapshot, current)) {
            displaced = true
            break
          }
        }
        if (!displaced) {
          for (const [key, before] of linkStateSnapshot) {
            if (topologyLinkStates.get(key)?.current !== before) {
              displaced = true
              break
            }
          }
        }
        if (!displaced) {
          for (const [key, before] of nodeStateSnapshot) {
            if (topologyNodeBiasStates.get(key)?.current !== before) {
              displaced = true
              break
            }
          }
        }
        if (!displaced) {
          zeroDisplacementUpdateCount++
          numericRefreshCacheHitCount++
          return currentSynchronizedActions
        }

        generatorVersion++
        const refreshStartedAt = performance.now()

        const synchronized = proposalActions
        for (
          let actionIndex = 0;
          actionIndex < synchronized.length;
          actionIndex++
        ) {
          const current = currentSynchronizedActions[actionIndex]
          const proposal = synchronized[actionIndex]
          if (current == null || proposal == null) continue
          if (
            current[0] === PhenotypeActionType.Link &&
            proposal[0] === PhenotypeActionType.Link
          ) {
            proposal[3] = current[3]
          } else if (
            current[0] === PhenotypeActionType.Activation &&
            proposal[0] === PhenotypeActionType.Activation
          ) {
            proposal[2] = current[2]
          }
        }
        for (const coord of linkCoords) {
          if (
            coord.sourceKey == null ||
            !activeSubCPPNKeys.has(coord.sourceKey)
          ) {
            continue
          }
          const action = synchronized[coord.actionIndex]
          if (action?.[0] !== PhenotypeActionType.Link) {
            throw new Error(
              `Expected DES substrate link at index ${coord.actionIndex}`
            )
          }
          coordinateInputs[0] = coord.x0
          coordinateInputs[1] = coord.y0
          coordinateInputs[2] = coord.x1
          coordinateInputs[3] = coord.y1
          const executor = getSubCPPNExecutor(coord.sourceKey)
          const generatorOutput =
            executor.forwardInto?.(coordinateInputs, subCPPNOutputs) ??
            executor.forward(coordinateInputs)
          const output = generatorOutput[0] as number
          action[3] =
            coord.sourceType === 'link'
              ? output * getCurrentTopologyLinkWeight(coord)
              : output
        }
        for (const coord of nodeCoords) {
          if (
            coord.sourceKey == null ||
            !activeSubCPPNKeys.has(coord.sourceKey)
          ) {
            continue
          }
          const action = synchronized[coord.actionIndex]
          if (action?.[0] !== PhenotypeActionType.Activation) {
            throw new Error(
              `Expected DES substrate activation at index ${coord.actionIndex}`
            )
          }
          coordinateInputs[0] = 0
          coordinateInputs[1] = 0
          coordinateInputs[2] = coord.x
          coordinateInputs[3] = coord.y
          const executor = getSubCPPNExecutor(coord.sourceKey)
          const generatorOutput =
            executor.forwardInto?.(coordinateInputs, subCPPNOutputs) ??
            executor.forward(coordinateInputs)
          const cppnBias = generatorOutput[1] as number
          action[2] =
            cppnBias +
            (coord.targetNodeKey == null
              ? 0
              : getCurrentTopologyNodeBias(coord.targetNodeKey))
        }

        proposalActions = currentSynchronizedActions
        currentSynchronizedActions = synchronized
        materializedVersion = generatorVersion
        numericRefreshCount++
        numericRefreshTimeMs += performance.now() - refreshStartedAt
        return synchronized
      } catch (error) {
        restoreProposal()
        generatorVersion = materializedVersion
        throw error
      }
    }

    result.parameterOwnership.adapter = {
      getOwnedParameters: collectOwnedParameters,
      reduceGradients,
      applyOwnedGradients,
      createGenomeUpdate: createDESGenomeUpdate,
      createRedevelopedPhenotype() {
        const update = createDESGenomeUpdate()
        const candidate = genome.clone()
        try {
          applyGenomeUpdate(candidate, update)
        } catch (error) {
          const ownership = createPhenotype(candidate).parameterOwnership
          const candidateParameters =
            ownership.kind === 'indirect' && ownership.adapter != null
              ? ownership.adapter.getOwnedParameters()
              : []
          const mismatch = describeOwnedParameterMismatch(
            initialOwnedParameters,
            candidateParameters
          )
          throw new Error(
            `DES detached-candidate source mismatch${mismatch == null ? '' : `: ${mismatch}`}`,
            { cause: error }
          )
        }
        return { phenotype: createPhenotype(candidate), update }
      },
      getDevelopmentMetrics: () => ({
        generatorVersion,
        materializedVersion,
        initialMaterializationCount: 1,
        numericRefreshCount,
        numericRefreshCacheHitCount,
        zeroGradientUpdateCount,
        zeroDisplacementUpdateCount,
        totalOwnerCount,
        activeOwnerCount: activeOwnerKeys.size,
        ownedParameterCount,
        numericRefreshTimeMs,
      }),
    }
  }

  return result
}

function restoreScalarStates<K, S extends { current: number }>(
  states: Map<K, S>,
  snapshot: Map<K, number>
): void {
  for (const key of states.keys()) {
    if (!snapshot.has(key)) states.delete(key)
  }
  for (const [key, current] of snapshot) {
    const state = states.get(key)
    if (state != null) state.current = current
  }
}

function parameterSnapshotsEqual(
  left: { weights: Float64Array; biases: Float64Array },
  right: { weights: Float64Array; biases: Float64Array }
): boolean {
  if (
    left.weights.length !== right.weights.length ||
    left.biases.length !== right.biases.length
  ) {
    return false
  }
  for (let index = 0; index < left.weights.length; index++) {
    if (left.weights[index] !== right.weights[index]) return false
  }
  for (let index = 0; index < left.biases.length; index++) {
    if (left.biases[index] !== right.biases[index]) return false
  }
  return true
}

function describeOwnedParameterMismatch(
  expected: readonly OwnedParameterValue[],
  actual: readonly OwnedParameterValue[]
): string | undefined {
  const actualByKey = new Map(
    actual.map((parameter) => [
      ownedParameterKey(parameter.ownerId, parameter.parameterId),
      parameter.value,
    ])
  )
  for (const parameter of expected) {
    const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
    const actualValue = actualByKey.get(key)
    if (actualValue == null && !actualByKey.has(key)) return `missing ${key}`
    if (!Object.is(actualValue, parameter.value)) {
      return `${key} expected ${parameter.value}, received ${String(actualValue)}`
    }
    actualByKey.delete(key)
  }
  const added = actualByKey.keys().next().value
  return added == null ? undefined : `unexpected ${added}`
}
