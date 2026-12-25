import type { NEATConfigOptions } from '../NEATConfigOptions.ts'

import type { ConfigData } from './ConfigData.ts'
import type { ConfigOptions } from './ConfigOptions.ts'

export interface ConfigProvider<
  NCO extends ConfigOptions = ConfigOptions,
  LCO extends ConfigOptions = ConfigOptions,
  CD extends ConfigData = ConfigData,
> {
  neat: () => NEATConfigOptions
  node: () => NCO
  link: () => LCO
  toJSON: () => CD
}
