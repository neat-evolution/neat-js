import type { NodeFactory, NodeFactoryOptions } from '@neat-evolution/core'

import type { NEATContext } from './NEATContext.ts'
import { NEATNode } from './NEATNode.ts'

export const createNode: NodeFactory<NEATContext> = (
  factoryOptions: NodeFactoryOptions
): NEATNode => {
  return new NEATNode(factoryOptions)
}
