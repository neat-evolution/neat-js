import {
  defaultNEATConfigOptions,
  type NEATConfigOptions,
} from '../NEATConfigOptions.ts'

import type { ConfigData } from './ConfigData.ts'
import type { ConfigFactoryOptions } from './ConfigFactoryOptions.ts'
import type { ConfigOptions } from './ConfigOptions.ts'
import type { ConfigProvider } from './ConfigProvider.ts'

export class CoreConfig<
  CFO extends ConfigFactoryOptions,
  NCO extends ConfigOptions,
  LCO extends ConfigOptions,
  CD extends ConfigData,
> implements ConfigProvider<NCO, LCO, CD> {
  public readonly neatConfig: NEATConfigOptions

  constructor(factoryOptions?: CFO) {
    this.neatConfig = { ...defaultNEATConfigOptions, ...factoryOptions?.neat }
  }

  neat() {
    return this.neatConfig
  }

  node(): NCO {
    throw new Error('Method not implemented.')
    // return this.nodeConfig
  }

  link(): LCO {
    throw new Error('Method not implemented.')
    // return this.linkConfig
  }

  toJSON(): CD {
    throw new Error('Method not implemented.')
    // return { neat: this.neatConfig }
  }
}
