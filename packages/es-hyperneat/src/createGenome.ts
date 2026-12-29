import type { GenomeFactory, InitConfig } from '@neat-evolution/core'
import { CPPNGenome, type CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'
import { seedLeoLocalityBias } from '@neat-evolution/hyperneat'
import type { RNG } from '@neat-evolution/utils'

import { CPPN_LEO_OUTPUT, createCPPNInitConfig } from './cppn.ts'
import type { ESHyperNEATContext } from './ESHyperNEATContext.ts'
import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.ts'

class ESHyperNEATLeoCPPNGenome extends CPPNGenome<ESHyperNEATGenomeOptions> {
  override async connect(rng: RNG): Promise<void> {
    await super.connect(rng)
    await seedLeoLocalityBias(this, CPPN_LEO_OUTPUT)
  }
}

export const createGenome: GenomeFactory<ESHyperNEATContext> = (
  configProvider: ESHyperNEATContext['Config']['Type'],
  stateProvider: ESHyperNEATContext['State']['Type'],
  genomeOptions: ESHyperNEATGenomeOptions,
  _initConfig: InitConfig,
  genomeFactoryOptions?: CPPNGenomeFactoryOptions
) => {
  const initConfig = createCPPNInitConfig(genomeOptions)
  if (genomeOptions.useLeo) {
    return new ESHyperNEATLeoCPPNGenome(
      configProvider,
      stateProvider,
      genomeOptions,
      // The genome is the CPPN, not the network that solves the task.
      initConfig,
      createGenome,
      genomeFactoryOptions
    )
  }
  return new CPPNGenome<ESHyperNEATGenomeOptions>(
    configProvider,
    stateProvider,
    genomeOptions,
    // The genome is the CPPN, not the network that solves the task.
    initConfig,
    createGenome,
    genomeFactoryOptions
  )
}
