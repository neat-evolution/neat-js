/** How networks start and how they change. All probabilities are from 0 to 1. */
export interface NEATConfigOptions {
  /** The chance that a new network has a link from an input to an output, for each pair. */
  initialLinkProbability: number
  /** How often a new network is mutated before it is scored for the first time. */
  initialMutations: number
  /** A new link gets a random weight, at most this far from 0. */
  initialLinkWeightSize: number

  /** The chance that a mutation moves weights. */
  mutateLinkWeightProbability: number
  /** The share of the weights that then move. One always does. */
  mutateLinkWeightShare: number
  /** A weight moves by a random step, at most this big. */
  mutateLinkWeightSize: number
  /** The chance that a mutation moves the bias of one hidden node or output. */
  mutateBiasProbability: number
  /** A bias moves by a random step, at most this big. */
  mutateBiasSize: number

  /** The chance that a mutation adds a link. */
  addLinkProbability: number
  /** The chance that a mutation removes a link. */
  removeLinkProbability: number
  /** The chance that a mutation puts a new hidden node in the middle of a link. */
  addNodeProbability: number
  /** The chance that a mutation removes a hidden node with its links. */
  removeNodeProbability: number

  /** Compare only the hidden nodes of two networks, and not their inputs and outputs. */
  onlyHiddenNodeDistance: boolean
  /** What links count when two networks are compared. Nodes count the rest, up to 1. */
  linkDistanceWeight: number
}

export const defaultNEATConfigOptions: NEATConfigOptions = {
  initialLinkProbability: 1,
  initialMutations: 0,
  initialLinkWeightSize: 0.5,
  mutateLinkWeightProbability: 0.9,
  mutateLinkWeightShare: 0.1,
  mutateLinkWeightSize: 0.5,
  mutateBiasProbability: 0.2,
  mutateBiasSize: 0.5,
  addLinkProbability: 0.2,
  removeLinkProbability: 0.08,
  addNodeProbability: 0.03,
  removeNodeProbability: 0.006,
  onlyHiddenNodeDistance: true,
  linkDistanceWeight: 0.5,
}
