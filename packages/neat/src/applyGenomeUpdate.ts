import {
  type GenomeUpdate,
  ownedParameterContentSignature,
  ownedParameterSetSignature,
  ownedParameterValuesFromActions,
  phenotypeStructuralSignature,
  toLinkKey,
  validateGenomeUpdate,
} from '@neat-evolution/core'

import { createPhenotype } from './createPhenotype.js'
import type { NEATGenome } from './NEATGenome.js'
import type { NEATLink } from './NEATLink.js'
import type { NEATNode } from './NEATNode.js'

export const NEAT_UPDATE_ALGORITHM = '@neat-evolution/neat'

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
    parameterContentSignature:
      ownedParameterContentSignature(currentParameters),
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
