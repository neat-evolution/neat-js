import type { NEATConfigOptions, NodeFactory } from '@neat-evolution/core'

import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import { DESHyperNEATNode } from './DESHyperNEATNode.ts'
import type { DESHyperNEATNodeFactoryOptions } from './DESHyperNEATNodeFactoryOptions.ts'

export type DESHyperNEATNodeFactory = NodeFactory<DESHyperNEATContext>

export const createNodeFactory =
  (options: DESHyperNEATGenomeOptions): DESHyperNEATNodeFactory =>
  (
    factoryOptions: DESHyperNEATNodeFactoryOptions,
    config: NEATConfigOptions,
    state: DESHyperNEATContext['State']['Node']
  ): DESHyperNEATNode => {
    return new DESHyperNEATNode(
      options,
      factoryOptions,
      config,
      state,
      createNodeFactory(options)
    )
  }
