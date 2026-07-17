import {
  type GenomeUpdate,
  isActionEdge,
  isActionNode,
  NodeType,
  nodeKeyToType,
  toLinkKey,
  validateGenomeUpdate,
  type WritebackPayload,
} from '@neat-evolution/core'
import type {
  CPPNGenome,
  CPPNGenomeOptions,
  CPPNNode,
} from '@neat-evolution/cppn'
import { writeBackWeights as writeCPPNWeights } from '@neat-evolution/cppn'
import { createPhenotype } from './createPhenotype.js'
import type { DESHyperNEATGenome } from './DESHyperNEATGenome.js'
import type { DESHyperNEATLink } from './DESHyperNEATLink.js'
import type { DESHyperNEATNode } from './DESHyperNEATNode.js'

export const writeBackWeights = (
  genome: DESHyperNEATGenome,
  payload: WritebackPayload
): void => {
  if (payload.auxiliary != null && payload.auxiliary.length > 0) {
    const auxiliaryMap = new Map(payload.auxiliary)
    const order = genome.connections.sortTopologically()
    const useBias = genome.genomeOptions.useBias === true
    let subKey = 0
    for (const action of order) {
      if (isActionEdge(action)) {
        const [sourceKey, targetKey] = action
        const subActions = auxiliaryMap.get(subKey)
        if (subActions != null) {
          const subCPPN = genome.getLinkCPPN(sourceKey, targetKey)
          if (subCPPN != null) {
            writeCPPNWeights(
              subCPPN as CPPNGenome<CPPNGenomeOptions>,
              subActions
            )
          }
        }
        subKey++
      } else if (isActionNode(action)) {
        const [nodeKey] = action
        const depth = genome.getDepth(nodeKey)
        const nodeType = nodeKeyToType(nodeKey)
        const ownsDevelopedBias =
          useBias &&
          (nodeType !== NodeType.Input || (depth != null && depth > 0))
        if ((depth != null && depth > 0) || ownsDevelopedBias) {
          const subActions = auxiliaryMap.get(subKey)
          if (subActions != null) {
            const subCPPN = genome.getNodeCPPN(nodeKey)
            if (subCPPN != null) {
              writeCPPNWeights(
                subCPPN as CPPNGenome<CPPNGenomeOptions>,
                subActions
              )
            }
          }
          subKey++
        }
      }
    }
  }

  if (payload.nodeBiasDeltas != null) {
    for (const [nodeKey, delta] of payload.nodeBiasDeltas) {
      const node = genome.getNodeByKey(nodeKey)
      if (node != null) node.bias += delta
    }
  }

  if (payload.topologyLinkWeightDeltas != null) {
    for (const [
      fromNodeKey,
      toNodeKey,
      delta,
    ] of payload.topologyLinkWeightDeltas) {
      const link = genome.links.get(toLinkKey(fromNodeKey, toNodeKey))
      if (link != null) {
        link.weight += delta
        genome.connections.setEdge(fromNodeKey, toNodeKey, link.weight)
      }
    }
  }
}

export const applyGenomeUpdate = (
  genome: DESHyperNEATGenome,
  update: GenomeUpdate
): void => {
  const currentPhenotype = createPhenotype(genome)
  const currentOwnership = currentPhenotype.parameterOwnership
  if (
    currentOwnership.kind !== 'indirect' ||
    currentOwnership.createGenomeUpdate == null
  ) {
    throw new Error('DES-HyperNEAT genome does not expose trainable ownership')
  }
  const current = currentOwnership.createGenomeUpdate()
  validateGenomeUpdate(update, {
    algorithm: '@neat-evolution/des-hyperneat',
    revision: genome.revision,
    structuralSignature: current.structuralSignature,
    parameterSignature: current.parameterSignature,
  })

  const cppnLinkUpdates: Array<{
    cppn: CPPNGenome<CPPNGenomeOptions>
    fromNodeKey: number
    toNodeKey: number
    link: { weight: number }
    value: number
  }> = []
  const cppnNodeUpdates: Array<{ node: CPPNNode; value: number }> = []
  const topologyLinkUpdates: Array<{
    link: DESHyperNEATLink
    fromNodeKey: number
    toNodeKey: number
    value: number
  }> = []
  const topologyNodeUpdates: Array<{
    node: DESHyperNEATNode
    value: number
  }> = []

  for (const parameter of update.parameters) {
    const ownerId = parameter.ownerId
    if (ownerId.kind === 'des-link-cppn') {
      const cppn = genome.getLinkCPPN(ownerId.fromNodeKey, ownerId.toNodeKey)
      if (cppn == null) throw new Error('Missing DES link CPPN update owner')
      stageCPPNParameter(
        cppn,
        parameter.parameterId,
        parameter.value,
        cppnLinkUpdates,
        cppnNodeUpdates
      )
    } else if (ownerId.kind === 'des-node-cppn') {
      const cppn = genome.getNodeCPPN(ownerId.nodeKey)
      if (cppn == null) throw new Error('Missing DES node CPPN update owner')
      stageCPPNParameter(
        cppn,
        parameter.parameterId,
        parameter.value,
        cppnLinkUpdates,
        cppnNodeUpdates
      )
    } else if (ownerId.kind === 'des-topology-link') {
      if (
        parameter.parameterId.kind !== 'owner-scalar' ||
        parameter.parameterId.name !== 'weight'
      ) {
        throw new Error('Invalid DES topology-link parameter')
      }
      const link = genome.links.get(
        toLinkKey(ownerId.fromNodeKey, ownerId.toNodeKey)
      )
      if (link == null)
        throw new Error('Missing DES topology link update owner')
      topologyLinkUpdates.push({
        link,
        fromNodeKey: ownerId.fromNodeKey,
        toNodeKey: ownerId.toNodeKey,
        value: parameter.value,
      })
    } else if (ownerId.kind === 'des-topology-node') {
      if (
        parameter.parameterId.kind !== 'owner-scalar' ||
        parameter.parameterId.name !== 'bias'
      ) {
        throw new Error('Invalid DES topology-node parameter')
      }
      const node = genome.getNodeByKey(ownerId.nodeKey)
      if (node == null)
        throw new Error('Missing DES topology node update owner')
      topologyNodeUpdates.push({ node, value: parameter.value })
    } else {
      throw new Error('DES-HyperNEAT genome update contains a foreign owner')
    }
  }

  for (const update of cppnLinkUpdates) {
    update.link.weight = update.value
    update.cppn.connections.setEdge(
      update.fromNodeKey,
      update.toNodeKey,
      update.value
    )
  }
  for (const update of cppnNodeUpdates) update.node.bias = update.value
  for (const update of topologyLinkUpdates) {
    update.link.weight = update.value
    genome.connections.setEdge(
      update.fromNodeKey,
      update.toNodeKey,
      update.value
    )
  }
  for (const update of topologyNodeUpdates) update.node.bias = update.value
  genome.commitUpdateRevision(update.sourceRevision, update.successorRevision)
}

function stageCPPNParameter(
  cppn: CPPNGenome<CPPNGenomeOptions>,
  parameterId: GenomeUpdate['parameters'][number]['parameterId'],
  value: number,
  linkUpdates: Array<{
    cppn: CPPNGenome<CPPNGenomeOptions>
    fromNodeKey: number
    toNodeKey: number
    link: { weight: number }
    value: number
  }>,
  nodeUpdates: Array<{ node: CPPNNode; value: number }>
): void {
  if (parameterId.kind === 'link-weight') {
    const link = cppn.links.get(
      toLinkKey(parameterId.fromNodeKey, parameterId.toNodeKey)
    )
    if (link == null) throw new Error('Missing DES sub-CPPN link parameter')
    linkUpdates.push({
      cppn,
      fromNodeKey: parameterId.fromNodeKey,
      toNodeKey: parameterId.toNodeKey,
      link,
      value,
    })
  } else if (parameterId.kind === 'node-bias') {
    const node = cppn.getNodeByKey(parameterId.nodeKey)
    if (node == null) throw new Error('Missing DES sub-CPPN node parameter')
    nodeUpdates.push({ node: node as CPPNNode, value })
  } else {
    throw new Error('Invalid DES sub-CPPN scalar parameter')
  }
}
