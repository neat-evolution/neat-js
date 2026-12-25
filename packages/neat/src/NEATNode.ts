import { CoreNode, type NodeFactoryOptions } from '@neat-evolution/core'
import { createNode } from './createNode.ts'
import type { NEATContext } from './NEATContext.ts'

export class NEATNode extends CoreNode<NEATContext> {
  constructor(factoryOptions: NodeFactoryOptions) {
    super(factoryOptions, null, null, createNode)
  }
}
