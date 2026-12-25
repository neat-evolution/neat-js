import type { ConfigData } from '../config/ConfigData.ts'
import type { StateData } from '../state/StateData.ts'

import type { GenomeFactoryOptions } from './GenomeFactoryOptions.ts'
import type { GenomeOptions } from './GenomeOptions.ts'

export interface GenomeData<
  CD extends ConfigData,
  SD extends StateData,
  HND,
  LD,
  GFO extends GenomeFactoryOptions<HND, LD>,
  GO extends GenomeOptions,
> {
  config: CD
  state: SD
  genomeOptions: GO
  factoryOptions: GFO
}
