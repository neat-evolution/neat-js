import type { ConfigFactory } from '@neat-evolution/core'
import { DESHyperNEATConfig } from './DESHyperNEATConfig.ts'
import type { DESHyperNEATConfigFactoryOptions } from './DESHyperNEATConfigFactoryOptions.ts'
import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'

export const createConfig: ConfigFactory<DESHyperNEATContext> = (
  factoryOptions?: DESHyperNEATConfigFactoryOptions
) => {
  return new DESHyperNEATConfig(factoryOptions)
}
