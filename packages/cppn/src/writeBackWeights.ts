import {
  type GenomeUpdate,
  isActionEdge,
  isActionNode,
  ownedParameterSetSignature,
  ownedParameterValuesFromActions,
  type ParameterOwnerId,
  type PhenotypeAction,
  PhenotypeActionType,
  parameterOwnerKey,
  phenotypeStructuralSignature,
  toLinkKey,
  validateGenomeUpdate,
} from '@neat-evolution/core'
import type { NEATLink } from '@neat-evolution/neat'

import type { CPPNGenome } from './CPPNGenome.js'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.js'
import type { CPPNNode } from './CPPNNode.js'
import { createPhenotype } from './createPhenotype.js'

export const CPPN_UPDATE_ALGORITHM = '@neat-evolution/cppn'

/**
 * Write trained phenotype weights and biases back to the genome.
 *
 * CPPN genomes have per-node bias (`CPPNNode.bias`), so this writes back
 * both link weights (from Link actions) and node biases (from Activation actions).
 */
export const writeBackWeights = (
  genome: CPPNGenome<CPPNGenomeOptions>,
  updatedActions: PhenotypeAction[]
): void => {
  const order = genome.connections.sortTopologically()

  for (let i = 0; i < order.length; i++) {
    const action = order[i] as (typeof order)[number]
    const updated = updatedActions[i]
    if (!updated) continue

    if (isActionEdge(action) && updated[0] === PhenotypeActionType.Link) {
      const [fromKey, toKey] = action
      const trainedWeight = updated[3] as number
      const linkKey = toLinkKey(fromKey, toKey)
      const link = genome.links.get(linkKey)
      if (link) {
        link.weight = trainedWeight
      }
      genome.connections.setEdge(fromKey, toKey, trainedWeight)
    } else if (
      isActionNode(action) &&
      updated[0] === PhenotypeActionType.Activation
    ) {
      const [nodeKey] = action
      const trainedBias = updated[2] as number
      const node =
        genome.hiddenNodes.get(nodeKey) ??
        genome.outputs.get(nodeKey) ??
        genome.inputs.get(nodeKey)
      if (node) {
        node.bias = trainedBias
      }
    }
  }
}

/** Apply a fully validated stable-key update to a standalone or owned CPPN. */
export const applyGenomeUpdate = (
  genome: CPPNGenome<CPPNGenomeOptions>,
  update: GenomeUpdate,
  algorithm = CPPN_UPDATE_ALGORITHM,
  ownerId: ParameterOwnerId = { kind: 'direct-genome' }
): void => {
  const phenotype = createPhenotype(genome)
  const parameterIds =
    phenotype.parameterOwnership.kind === 'direct'
      ? phenotype.parameterOwnership.parameterIds
      : undefined
  const currentParameters = ownedParameterValuesFromActions(
    phenotype.actions,
    ownerId,
    parameterIds
  )
  validateGenomeUpdate(update, {
    algorithm,
    revision: genome.revision,
    structuralSignature: phenotypeStructuralSignature(phenotype, parameterIds),
    parameterSignature: ownedParameterSetSignature(currentParameters),
  })

  const linkUpdates: Array<{
    fromNodeKey: number
    toNodeKey: number
    value: number
    link: NEATLink
  }> = []
  const nodeUpdates: Array<{ value: number; node: CPPNNode }> = []

  for (const parameter of update.parameters) {
    if (parameterOwnerKey(parameter.ownerId) !== parameterOwnerKey(ownerId)) {
      throw new Error('CPPN genome update contains a foreign parameter owner')
    }
    if (parameter.parameterId.kind === 'link-weight') {
      const { fromNodeKey, toNodeKey } = parameter.parameterId
      const link = genome.links.get(toLinkKey(fromNodeKey, toNodeKey))
      if (link == null) {
        throw new Error(
          `CPPN genome update targets missing link ${fromNodeKey}:${toNodeKey}`
        )
      }
      linkUpdates.push({ fromNodeKey, toNodeKey, value: parameter.value, link })
    } else if (parameter.parameterId.kind === 'node-bias') {
      const node = genome.getNodeByKey(parameter.parameterId.nodeKey)
      if (node == null) {
        throw new Error(
          `CPPN genome update targets missing node ${parameter.parameterId.nodeKey}`
        )
      }
      nodeUpdates.push({ value: parameter.value, node: node as CPPNNode })
    } else {
      throw new Error('CPPN genome update contains an unsupported parameter')
    }
  }

  for (const { fromNodeKey, toNodeKey, value, link } of linkUpdates) {
    link.weight = value
    genome.connections.setEdge(fromNodeKey, toNodeKey, value)
  }
  for (const { value, node } of nodeUpdates) node.bias = value
  genome.commitUpdateRevision(update.sourceRevision, update.successorRevision)
}
