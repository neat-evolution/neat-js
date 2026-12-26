import type { GenomeFactory, InitConfig } from '@neat-evolution/core'
import { CPPNGenome, type CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'

import { cppnInitConfig } from './cppn.ts'
import type { ESHyperNEATContext } from './ESHyperNEATContext.ts'
import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.ts'

export const createGenome: GenomeFactory<ESHyperNEATContext> = (
  configProvider: ESHyperNEATContext['Config']['Type'],
  stateProvider: ESHyperNEATContext['State']['Type'],
  genomeOptions: ESHyperNEATGenomeOptions,
  _initConfig: InitConfig,
  genomeFactoryOptions?: CPPNGenomeFactoryOptions
) => {
  return new CPPNGenome<ESHyperNEATGenomeOptions>(
    configProvider,
    stateProvider,
    genomeOptions,
    // The genome is the CPPN, not the network that solves the task.
    cppnInitConfig,
    createGenome,
    genomeFactoryOptions
  )
}
