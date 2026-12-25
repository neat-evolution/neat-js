import type { NodeType } from './NodeType.ts'

export type NodeId = number

export interface NodeRef {
  type: NodeType
  id: NodeId
}
