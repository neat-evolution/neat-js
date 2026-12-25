import type { NodeId } from './NodeRef.ts'
import type { NodeType } from './NodeType.ts'

// FIXME: use a tuple instead of an object
export interface NodeFactoryOptions {
  type: NodeType
  id: NodeId
  bias?: number
}
