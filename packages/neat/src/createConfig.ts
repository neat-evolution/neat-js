import type { ConfigFactory } from '@neat-evolution/core'
import { NEATConfig } from './NEATConfig.ts'
import type { NEATContext } from './NEATContext.ts'

export const createConfig: ConfigFactory<NEATContext> = (factoryOptions) => {
  return new NEATConfig(factoryOptions)
}
