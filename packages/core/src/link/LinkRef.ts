import type { NodeKey } from '../node/nodeRefToKey.ts'

export interface LinkRef {
  from: NodeKey
  to: NodeKey
}
