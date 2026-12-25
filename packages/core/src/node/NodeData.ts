import type { ConfigOptions } from '../config/ConfigOptions.ts'

import type { NodeFactoryOptions } from './NodeFactoryOptions.ts'

export interface NodeData<
  NFO extends NodeFactoryOptions,
  NCO extends ConfigOptions,
  NSD,
> {
  config: NCO
  state: NSD
  factoryOptions: NFO
}
