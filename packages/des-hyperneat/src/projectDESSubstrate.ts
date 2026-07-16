import {
  type LinkCoord,
  type LinkKey,
  type NodeCoord,
  type NodeKey,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  toLinkKey,
  type WritebackPayload,
} from '@neat-evolution/core'
import { createExecutor, projectCPPN } from '@neat-evolution/executor'

interface ProjectionGroup {
  links: LinkCoord[]
  nodes: NodeCoord[]
}

export interface DESSubstrateProjectionOptions {
  learningRate: number
  epochs: number
  tolerance: number
  originalActions: PhenotypeAction[]
  trainedActions: PhenotypeAction[]
  linkCoords: LinkCoord[]
  nodeCoords: NodeCoord[]
  subCPPNPhenotypes: Map<number, Phenotype>
  getTopologyNodeBias: (nodeKey: NodeKey) => number
}

const getOrCreateGroup = (
  groups: Map<number, ProjectionGroup>,
  key: number
): ProjectionGroup => {
  let group = groups.get(key)
  if (group == null) {
    group = { links: [], nodes: [] }
    groups.set(key, group)
  }
  return group
}

const actionParameterChanged = (
  originalActions: PhenotypeAction[],
  trainedActions: PhenotypeAction[],
  actionIndex: number
): boolean => {
  const original = originalActions[actionIndex]
  const trained = trainedActions[actionIndex]
  if (original == null || trained == null || original[0] !== trained[0]) {
    return false
  }
  return original[2] !== trained[2] || original[3] !== trained[3]
}

/**
 * Project a fixed, locally trained DES substrate back into its owning CPPNs.
 * Topology-link scalars and topology-node biases take the least-squares
 * residual that their multiplicative/additive composition can represent.
 */
export const projectDESSubstrate = (
  options: DESSubstrateProjectionOptions
): WritebackPayload => {
  const groups = new Map<number, ProjectionGroup>()
  for (const coord of options.linkCoords) {
    if (coord.sourceKey != null) {
      getOrCreateGroup(groups, coord.sourceKey).links.push(coord)
    }
  }
  for (const coord of options.nodeCoords) {
    if (coord.sourceKey != null) {
      getOrCreateGroup(groups, coord.sourceKey).nodes.push(coord)
    }
  }

  const auxiliary: Array<[key: number, actions: PhenotypeAction[]]> = []
  const nodeBiasDeltas = new Map<NodeKey, number>()
  const topologyLinkDeltas = new Map<
    LinkKey,
    [fromNodeKey: NodeKey, toNodeKey: NodeKey, delta: number]
  >()

  for (const [key, group] of groups) {
    const isActive = [...group.links, ...group.nodes].some((coord) =>
      actionParameterChanged(
        options.originalActions,
        options.trainedActions,
        coord.actionIndex
      )
    )
    if (!isActive) continue

    const cppnPhenotype = options.subCPPNPhenotypes.get(key)
    if (cppnPhenotype == null) {
      throw new Error(`Sub-CPPN phenotype not found for key ${key}`)
    }

    const targetActions: PhenotypeAction[] = new Array(
      options.trainedActions.length
    )
    const topologyLinkCoord = group.links.find(
      (coord) => coord.sourceType === 'link'
    )
    let projectionLinkWeight = topologyLinkCoord?.linkWeight ?? 1

    // A zero topology scalar cannot express a newly trained nonzero weight.
    // Seed it with the least-squares scale of the original CPPN outputs, or
    // one when both the scalar and original outputs are zero.
    if (topologyLinkCoord != null && Math.abs(projectionLinkWeight) < 1e-12) {
      let numerator = 0
      let denominator = 0
      for (const coord of group.links) {
        const trained = options.trainedActions[coord.actionIndex]
        if (trained?.[0] !== PhenotypeActionType.Link) continue
        const rawOutput = coord.subCPPNOutput ?? 0
        numerator += trained[3] * rawOutput
        denominator += rawOutput * rawOutput
      }
      projectionLinkWeight = denominator > 1e-24 ? numerator / denominator : 1
      if (Math.abs(projectionLinkWeight) < 1e-12) {
        projectionLinkWeight = 1
      }
    }

    for (const coord of group.links) {
      const trained = options.trainedActions[coord.actionIndex]
      if (trained?.[0] !== PhenotypeActionType.Link) {
        throw new Error(
          `Expected trained DES link action at index ${coord.actionIndex}`
        )
      }
      const targetWeight =
        coord.sourceType === 'link'
          ? trained[3] / projectionLinkWeight
          : trained[3]
      targetActions[coord.actionIndex] = [
        PhenotypeActionType.Link,
        trained[1],
        trained[2],
        targetWeight,
      ]
    }

    for (const coord of group.nodes) {
      const trained = options.trainedActions[coord.actionIndex]
      if (trained?.[0] !== PhenotypeActionType.Activation) {
        throw new Error(
          `Expected trained DES node action at index ${coord.actionIndex}`
        )
      }
      const topologyBias =
        coord.targetNodeKey == null
          ? 0
          : options.getTopologyNodeBias(coord.targetNodeKey)
      targetActions[coord.actionIndex] = [
        PhenotypeActionType.Activation,
        trained[1],
        trained[2] - topologyBias,
        trained[3],
      ]
    }

    const projected = projectCPPN(
      cppnPhenotype,
      group.links,
      group.nodes,
      targetActions,
      options
    )
    auxiliary.push([key, projected.actions])

    const projectedExecutor = createExecutor({
      ...cppnPhenotype,
      actions: projected.actions,
    })

    if (
      topologyLinkCoord?.topologyFromNodeKey != null &&
      topologyLinkCoord.topologyToNodeKey != null
    ) {
      let numerator = 0
      let denominator = 0
      for (const coord of group.links) {
        const trained = options.trainedActions[coord.actionIndex]
        if (trained?.[0] !== PhenotypeActionType.Link) continue
        const output = projectedExecutor.forward([
          coord.x0,
          coord.y0,
          coord.x1,
          coord.y1,
        ])[0] as number
        numerator += trained[3] * output
        denominator += output * output
      }
      const projectedTopologyWeight =
        denominator > 1e-24 ? numerator / denominator : projectionLinkWeight
      const delta =
        projectedTopologyWeight - (topologyLinkCoord.linkWeight ?? 1)
      if (delta !== 0) {
        const fromNodeKey = topologyLinkCoord.topologyFromNodeKey
        const toNodeKey = topologyLinkCoord.topologyToNodeKey
        topologyLinkDeltas.set(toLinkKey(fromNodeKey, toNodeKey), [
          fromNodeKey,
          toNodeKey,
          delta,
        ])
      }
    }

    if (group.nodes.length > 0) {
      const biasResidualsByNode = new Map<
        NodeKey,
        { total: number; count: number }
      >()
      for (const coord of group.nodes) {
        if (coord.targetNodeKey == null) continue
        const trained = options.trainedActions[coord.actionIndex]
        if (trained?.[0] !== PhenotypeActionType.Activation) continue
        const cppnBias = projectedExecutor.forward([
          0,
          0,
          coord.x,
          coord.y,
        ])[1] as number
        const topologyBias = options.getTopologyNodeBias(coord.targetNodeKey)
        const residual = trained[2] - (cppnBias + topologyBias)
        const previous = biasResidualsByNode.get(coord.targetNodeKey)
        biasResidualsByNode.set(coord.targetNodeKey, {
          total: (previous?.total ?? 0) + residual,
          count: (previous?.count ?? 0) + 1,
        })
      }
      for (const [nodeKey, residual] of biasResidualsByNode) {
        const delta = residual.total / residual.count
        if (delta !== 0) nodeBiasDeltas.set(nodeKey, delta)
      }
    }
  }

  const payload: WritebackPayload = { actions: [] }
  if (auxiliary.length > 0) payload.auxiliary = auxiliary
  if (nodeBiasDeltas.size > 0) {
    payload.nodeBiasDeltas = Array.from(nodeBiasDeltas.entries())
  }
  if (topologyLinkDeltas.size > 0) {
    payload.topologyLinkWeightDeltas = Array.from(topologyLinkDeltas.values())
  }
  return payload
}
