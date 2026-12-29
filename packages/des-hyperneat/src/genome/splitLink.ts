import { type Activation, type NodeKey, toLinkKey } from '@neat-evolution/core'
import type { CPPNGenome, CPPNGenomeOptions } from '@neat-evolution/cppn'
import type { RNG } from '@neat-evolution/utils'

export const splitLink = async (
  genome: CPPNGenome<CPPNGenomeOptions>,
  from: NodeKey,
  to: NodeKey,
  weight: number,
  weight2: number,
  activation: Activation,
  bias: number,
  rng?: RNG
): Promise<NodeKey> => {
  const linkKey = toLinkKey(from, to)
  const existingLink = genome.links.get(linkKey)
  if (existingLink == null) {
    throw new Error('Cannot split non-existing link')
  }
  const newNodeKey = await genome.state.getSplitInnovation(from, to)

  await genome.splitLink(from, to, newNodeKey, undefined, rng)

  const hiddenNode = genome.hiddenNodes.get(newNodeKey)
  if (hiddenNode == null) {
    throw new Error('Hidden node not found')
  }

  hiddenNode.activation = activation
  hiddenNode.bias = bias

  const newSourceKey = toLinkKey(from, newNodeKey)
  const newTargetKey = toLinkKey(newNodeKey, to)

  const newSourceLink = genome.links.get(newSourceKey)
  const newTargetLink = genome.links.get(newTargetKey)

  if (newSourceLink == null || newTargetLink == null) {
    throw new Error('Link not found')
  }

  newSourceLink.weight = weight
  newTargetLink.weight = weight2
  if (newSourceLink.recurrent !== true) {
    genome.connections.setEdge(from, newNodeKey, weight)
  }
  if (newTargetLink.recurrent !== true) {
    genome.connections.setEdge(newNodeKey, to, weight2)
  }

  return newNodeKey
}
