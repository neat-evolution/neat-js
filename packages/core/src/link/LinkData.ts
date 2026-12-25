import type { ConfigOptions } from '../config/ConfigOptions.ts'

import type { LinkFactoryOptions } from './LinkFactoryOptions.ts'

export interface LinkData<
  LFO extends LinkFactoryOptions,
  LCO extends ConfigOptions,
  LSD,
> {
  config: LCO
  state: LSD
  factoryOptions: LFO
}
