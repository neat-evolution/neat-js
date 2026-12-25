import type { NodeKey } from '../node/nodeRefToKey.ts'
import type { InnovationKey } from '../state/hashInnovationKey.ts'

export interface LinkFactoryOptions {
  from: NodeKey
  to: NodeKey
  weight: number
  innovation: InnovationKey
}
