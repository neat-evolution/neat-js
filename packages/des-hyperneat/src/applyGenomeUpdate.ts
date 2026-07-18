import {
  type GenomeUpdate,
  ownedParameterContentSignature,
  ownedParameterKey,
  toLinkKey,
  validateGenomeUpdate,
} from '@neat-evolution/core'
import type {
  CPPNGenome,
  CPPNGenomeOptions,
  CPPNNode,
} from '@neat-evolution/cppn'
import { createPhenotype } from './createPhenotype.js'
import type { DESHyperNEATGenome } from './DESHyperNEATGenome.js'
import type { DESHyperNEATLink } from './DESHyperNEATLink.js'
import type { DESHyperNEATNode } from './DESHyperNEATNode.js'

export const applyGenomeUpdate = (
  genome: DESHyperNEATGenome,
  update: GenomeUpdate
): void => {
  const currentPhenotype = createPhenotype(genome)
  const currentOwnership = currentPhenotype.parameterOwnership
  if (
    currentOwnership.kind !== 'indirect' ||
    currentOwnership.adapter == null
  ) {
    throw new Error('DES-HyperNEAT genome does not expose trainable ownership')
  }
  const current = currentOwnership.adapter.createGenomeUpdate()
  const currentContentSignature = ownedParameterContentSignature(
    current.parameters
  )
  if (
    update.sourceRevision === genome.revision &&
    update.sourceParameterContentSignature !== currentContentSignature
  ) {
    const cloneOwnership = createPhenotype(genome.clone()).parameterOwnership
    const cloneParameters =
      cloneOwnership.kind === 'indirect' && cloneOwnership.adapter != null
        ? cloneOwnership.adapter.getOwnedParameters()
        : []
    throw new Error(
      `DES genome update source content mismatch: ${describeFirstMismatch(current.parameters, cloneParameters) ?? 'target differs from both its clone and update source'}`
    )
  }
  validateGenomeUpdate(update, {
    algorithm: '@neat-evolution/des-hyperneat',
    revision: genome.revision,
    structuralSignature: current.structuralSignature,
    parameterSignature: current.parameterSignature,
    parameterContentSignature: currentContentSignature,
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

function describeFirstMismatch(
  current: readonly GenomeUpdate['parameters'][number][],
  cloned: readonly GenomeUpdate['parameters'][number][]
): string | undefined {
  const clonedByKey = new Map(
    cloned.map((parameter) => [
      ownedParameterKey(parameter.ownerId, parameter.parameterId),
      parameter.value,
    ])
  )
  for (const parameter of current) {
    const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
    const clonedValue = clonedByKey.get(key)
    if (clonedValue == null && !clonedByKey.has(key)) {
      return `clone is missing ${key}`
    }
    if (!Object.is(parameter.value, clonedValue)) {
      return `${key} is ${parameter.value} on the target and ${String(clonedValue)} after cloning`
    }
    clonedByKey.delete(key)
  }
  const added = clonedByKey.keys().next().value
  return added == null ? undefined : `clone unexpectedly added ${added}`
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
