import type { NodeKey } from '../node/nodeRefToKey.ts'
import type { InnovationKey } from '../state/hashInnovationKey.ts'

export interface LinkFactoryOptions {
  from: NodeKey
  to: NodeKey
  weight: number
  innovation: InnovationKey
  /** When `true`, this link reads the source node's value from tick `t - 1`. */
  recurrent?: boolean
}
