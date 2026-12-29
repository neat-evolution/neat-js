import type {
  GenomeFactoryOptions,
  InnovationKey,
  NodeId,
  NodeKey,
} from '@neat-evolution/core'

export type NEATHiddenNodeData = NodeId | [id: NodeId, bias: number]

export type NEATOutputNodeData = [id: NodeId, bias: number]

export type NEATLinkData =
  | [from: NodeKey, to: NodeKey, weight: number, innovation: InnovationKey]
  | [
      from: NodeKey,
      to: NodeKey,
      weight: number,
      innovation: InnovationKey,
      recurrent: true,
    ]

export interface NEATGenomeFactoryOptions extends GenomeFactoryOptions<
  NEATHiddenNodeData,
  NEATLinkData
> {
  /** Nonzero output biases. Omitted to preserve the legacy zero-bias shape. */
  outputs?: NEATOutputNodeData[]
}
