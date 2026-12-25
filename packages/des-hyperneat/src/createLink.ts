import type { LinkFactory, NEATConfigOptions } from '@neat-evolution/core'

import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import { DESHyperNEATLink } from './DESHyperNEATLink.ts'
import type { DESHyperNEATLinkFactoryOptions } from './DESHyperNEATLinkFactoryOptions.ts'

export type DESHyperNEATLinkFactory = LinkFactory<DESHyperNEATContext>

export const createLinkFactory =
  (options: DESHyperNEATGenomeOptions): DESHyperNEATLinkFactory =>
  (
    factoryOptions: DESHyperNEATLinkFactoryOptions,
    config: NEATConfigOptions,
    state: DESHyperNEATContext['State']['Link']
  ) => {
    return new DESHyperNEATLink(
      options,
      factoryOptions,
      config,
      state,
      createLinkFactory(options)
    )
  }
