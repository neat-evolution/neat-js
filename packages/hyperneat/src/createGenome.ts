import type { GenomeFactory, InitConfig } from '@neat-evolution/core'
import { CPPNGenome, type CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'

import { createCPPNInitConfig } from './createCPPNInitConfig.ts'
import type { HyperNEATContext } from './HyperNEATContext.ts'
import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'

export const createGenome: GenomeFactory<HyperNEATContext> = (
  configProvider: HyperNEATContext['Config']['Type'],
  stateProvider: HyperNEATContext['State']['Type'],
  genomeOptions: HyperNEATGenomeOptions,
  _initConfig: InitConfig,
  genomeFactoryOptions?: CPPNGenomeFactoryOptions
) => {
  return new CPPNGenome<HyperNEATGenomeOptions>(
    configProvider,
    stateProvider,
    genomeOptions,
    // The genome is the CPPN, not the network that solves the task.
    createCPPNInitConfig(genomeOptions),
    createGenome,
    genomeFactoryOptions
  )
}
