import {
  CoreConfig,
  defaultNEATConfigOptions,
  type NEATConfigOptions,
} from '@neat-evolution/core'

import type { DESHyperNEATConfigData } from './DESHyperNEATConfigData.ts'
import type { DESHyperNEATConfigFactoryOptions } from './DESHyperNEATConfigFactoryOptions.ts'

/**
 * A CPPN needs a few mutations before it paints a pattern. Each one changes every CPPN of a genome, and
 * can also add nodes and links, so many of them make the first networks large and slow.
 */
export const INITIAL_MUTATIONS = 10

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
