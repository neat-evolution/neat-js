import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type {
  ConfigLinkOptionsOf,
  LinkFactoryOptionsOf,
  LinkTypeOf,
  StateLinkOf,
} from '../contexts/helpers.ts'

import type { LinkFactoryOptions } from './LinkFactoryOptions.ts'

export interface LinkFactory<Ctx extends AlgorithmContext> {
  (
    factoryOptions: LinkFactoryOptions,
    config: ConfigLinkOptionsOf<Ctx>,
    state: StateLinkOf<Ctx>
  ): LinkTypeOf<Ctx>
  (
    factoryOptions: LinkFactoryOptions & Partial<LinkFactoryOptionsOf<Ctx>>,
    config: ConfigLinkOptionsOf<Ctx>,
    state: StateLinkOf<Ctx>
  ): LinkTypeOf<Ctx>
}
