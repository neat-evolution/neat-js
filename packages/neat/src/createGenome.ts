import type { GenomeFactory, InitConfig } from '@neat-evolution/core'

import type { NEATContext } from './NEATContext.ts'
import { NEATGenome } from './NEATGenome.ts'
import type { NEATGenomeFactoryOptions } from './NEATGenomeFactoryOptions.ts'
import type { NEATGenomeOptions } from './NEATGenomeOptions.ts'

export const createGenome: GenomeFactory<NEATContext> = (
  configProvider: NEATContext['Config']['Type'],
  stateProvider: NEATContext['State']['Type'],
  genomeOptions: NEATGenomeOptions,
  initConfig: InitConfig,
  genomeFactoryOptions?: NEATGenomeFactoryOptions
) => {
  return new NEATGenome(
    configProvider,
    stateProvider,
    genomeOptions,
    initConfig,
    genomeFactoryOptions
  )
}
