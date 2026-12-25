import type { GenomeFactory, InitConfig } from '@neat-evolution/core'

import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import { DESHyperNEATGenome } from './DESHyperNEATGenome.ts'
import type { DESHyperNEATGenomeFactoryOptions } from './DESHyperNEATGenomeFactoryOptions.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'

export type DESHyperNEATGenomeFactory = GenomeFactory<DESHyperNEATContext>

export const createGenome: DESHyperNEATGenomeFactory = (
  configProvider: DESHyperNEATContext['Config']['Type'],
  stateProvider: DESHyperNEATContext['State']['Type'],
  genomeOptions: DESHyperNEATGenomeOptions,
  initConfig: InitConfig,
  genomeFactoryOptions?: DESHyperNEATGenomeFactoryOptions
) => {
  return new DESHyperNEATGenome(
    configProvider,
    stateProvider,
    genomeOptions,
    initConfig,
    createGenome,
    genomeFactoryOptions
  )
}
