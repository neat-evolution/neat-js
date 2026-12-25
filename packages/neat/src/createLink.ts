import type { LinkFactory, LinkFactoryOptions } from '@neat-evolution/core'

import type { NEATContext } from './NEATContext.ts'
import { NEATLink } from './NEATLink.ts'

export const createLink: LinkFactory<NEATContext> = (
  factoryOptions: LinkFactoryOptions
): NEATLink => {
  return new NEATLink(factoryOptions)
}
