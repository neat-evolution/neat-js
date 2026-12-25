import type {
  ConfigData,
  GenomeFactoryOptions,
  GenomeOptions,
  StateData,
} from '@neat-evolution/core'

import type { PopulationFactoryOptions } from './PopulationFactoryOptions.ts'
import type { PopulationOptions } from './PopulationOptions.ts'

export interface PopulationData<
  CD extends ConfigData,
  SD extends StateData,
  HND,
  LD,
  GFO extends GenomeFactoryOptions<HND, LD>,
  GO extends GenomeOptions,
> {
  // shared state
  config: CD
  genomeOptions: GO

  // population state
  algorithmId: string
  populationOptions: PopulationOptions

  // population factory
  factoryOptions: PopulationFactoryOptions<CD, SD, HND, LD, GFO, GO>
}
