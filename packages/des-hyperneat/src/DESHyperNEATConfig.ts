import {
  CoreConfig,
  defaultNEATConfigOptions,
  type NEATConfigOptions,
} from '@neat-evolution/core'
import { INITIAL_MUTATIONS } from '@neat-evolution/hyperneat'

import type { DESHyperNEATConfigData } from './DESHyperNEATConfigData.ts'
import type { DESHyperNEATConfigFactoryOptions } from './DESHyperNEATConfigFactoryOptions.ts'

export class DESHyperNEATConfig extends CoreConfig<
  DESHyperNEATConfigFactoryOptions,
  NEATConfigOptions,
  NEATConfigOptions,
  DESHyperNEATConfigData
> {
  public readonly cppn: NEATConfigOptions

  constructor(factoryOptions?: DESHyperNEATConfigFactoryOptions) {
    super({
      neat: { initialMutations: INITIAL_MUTATIONS, ...factoryOptions?.neat },
    })
    this.cppn = { ...defaultNEATConfigOptions, ...factoryOptions?.cppn }
  }

  override node() {
    return this.cppn
  }

  override link() {
    return this.cppn
  }

  override toJSON() {
    return {
      cppn: this.cppn,
      neat: this.neatConfig,
    }
  }
}
