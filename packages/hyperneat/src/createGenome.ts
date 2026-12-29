import type { GenomeFactory, InitConfig } from '@neat-evolution/core'
import { CPPNGenome, type CPPNGenomeFactoryOptions } from '@neat-evolution/cppn'
import type { RNG } from '@neat-evolution/utils'

import { createCPPNInitConfig } from './createCPPNInitConfig.ts'
import type { HyperNEATContext } from './HyperNEATContext.ts'
import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'
import { seedLeoLocalityBias } from './seedLeoLocalityBias.ts'

class HyperNEATLeoCPPNGenome extends CPPNGenome<HyperNEATGenomeOptions> {
  override async connect(rng: RNG): Promise<void> {
    await super.connect(rng)
    const leoOutputId = this.initConfig.outputs - 1
    await seedLeoLocalityBias(this, leoOutputId)
  }
}

export const createGenome: GenomeFactory<HyperNEATContext> = (
  configProvider: HyperNEATContext['Config']['Type'],
  stateProvider: HyperNEATContext['State']['Type'],
  genomeOptions: HyperNEATGenomeOptions,
  _initConfig: InitConfig,
  genomeFactoryOptions?: CPPNGenomeFactoryOptions
) => {
  const cppnInitConfig = createCPPNInitConfig(genomeOptions)
  if (genomeOptions.useLeo) {
    return new HyperNEATLeoCPPNGenome(
      configProvider,
      stateProvider,
      genomeOptions,
      // The genome is the CPPN, not the network that solves the task.
      cppnInitConfig,
      createGenome,
      genomeFactoryOptions
    )
  }
  return new CPPNGenome<HyperNEATGenomeOptions>(
    configProvider,
    stateProvider,
    genomeOptions,
    // The genome is the CPPN, not the network that solves the task.
    cppnInitConfig,
    createGenome,
    genomeFactoryOptions
  )
}
