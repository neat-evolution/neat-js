import {
  type GenomeUpdate,
  isActionEdge,
  isActionNode,
  ownedParameterSetSignature,
  ownedParameterValuesFromActions,
  type PhenotypeAction,
  PhenotypeActionType,
  phenotypeStructuralSignature,
  toLinkKey,
  validateGenomeUpdate,
} from '@neat-evolution/core'

import { createPhenotype } from './createPhenotype.js'
import type { NEATGenome } from './NEATGenome.js'
import type { NEATLink } from './NEATLink.js'
import type { NEATNode } from './NEATNode.js'

export const NEAT_UPDATE_ALGORITHM = '@neat-evolution/neat'

/**
 * Write trained phenotype weights back to the genome's links and node biases.
 *
 * Walks the topological order (matching the phenotype action order)
 * and updates each link's weight and each node's bias.
 */
export const writeBackWeights = (
  genome: NEATGenome,
  updatedActions: PhenotypeAction[]
): void => {
  const order = genome.connections.sortTopologically()

  for (let i = 0; i < order.length; i++) {
    const action = order[i] as (typeof order)[number]
    const updated = updatedActions[i]

    if (
      isActionEdge(action) &&
      updated &&
      updated[0] === PhenotypeActionType.Link
    ) {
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
      updated &&
      updated[0] === PhenotypeActionType.Activation
    ) {
      const [nodeKey] = action
      const trainedBias = updated[2] as number
      const node = genome.getNodeByKey(nodeKey)
      if (node) {
        node.bias = trainedBias
      }
    }
  }
}

/** Apply one fully validated, stable-keyed inheritable parameter update. */
export const applyGenomeUpdate = (
  genome: NEATGenome,
  update: GenomeUpdate,
  algorithm = NEAT_UPDATE_ALGORITHM
): void => {
  const phenotype = createPhenotype(genome)
  const parameterIds =
    phenotype.parameterOwnership.kind === 'direct'
      ? phenotype.parameterOwnership.parameterIds
      : undefined
  const currentParameters = ownedParameterValuesFromActions(
    phenotype.actions,
    { kind: 'direct-genome' },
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
  const nodeUpdates: Array<{
    value: number
    node: NEATNode
  }> = []

  for (const parameter of update.parameters) {
    if (parameter.ownerId.kind !== 'direct-genome') {
      throw new Error('NEAT genome update contains a foreign parameter owner')
    }
    if (parameter.parameterId.kind === 'link-weight') {
      const { fromNodeKey, toNodeKey } = parameter.parameterId
      const link = genome.links.get(toLinkKey(fromNodeKey, toNodeKey))
      if (link == null) {
        throw new Error(
          `NEAT genome update targets missing link ${fromNodeKey}:${toNodeKey}`
        )
      }
      linkUpdates.push({
        fromNodeKey,
        toNodeKey,
        value: parameter.value,
        link,
      })
    } else if (parameter.parameterId.kind === 'node-bias') {
      const node = genome.getNodeByKey(parameter.parameterId.nodeKey)
      if (node == null) {
        throw new Error(
          `NEAT genome update targets missing node ${parameter.parameterId.nodeKey}`
        )
      }
      nodeUpdates.push({ value: parameter.value, node })
    } else {
      throw new Error('NEAT genome update contains an unsupported parameter')
    }
  }

  for (const { fromNodeKey, toNodeKey, value, link } of linkUpdates) {
    link.weight = value
    genome.connections.setEdge(fromNodeKey, toNodeKey, value)
  }
  for (const { value, node } of nodeUpdates) {
    node.bias = value
  }
  genome.commitUpdateRevision(update.sourceRevision, update.successorRevision)
}
