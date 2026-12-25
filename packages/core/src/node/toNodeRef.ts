import type { CoreNode } from './CoreNode.ts'
import type { NodeFactoryOptions } from './NodeFactoryOptions.ts'
import type { NodeRef, NodeRefTuple } from './NodeRef.ts'

export const isNode = <N extends CoreNode>(node: N | NodeRef): node is N => {
  return (node as N).toFactoryOptions != null
}

export const toNodeRef = <N extends CoreNode>(node: N | NodeRef): NodeRef => {
  if (isNode(node)) {
    return node.toFactoryOptions()
  }
  return { ...node }
}

export const toNodeRefTuple = <N extends CoreNode>(
  node: N | NodeRef
): NodeRefTuple => {
  if (isNode(node)) {
    const { type, id } = node.toFactoryOptions() as NodeFactoryOptions
    return [type, id]
  }
  return [node.type, node.id]
}
