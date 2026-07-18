import type {
  NEATGenomeData,
  NEATGenomeFactoryOptions,
} from '@neat-evolution/neat'
import type { ExperimentalPPOState } from './types.js'

export interface ExperimentalNEATGenomeFactoryOptions
  extends NEATGenomeFactoryOptions {
  experimentalPPOState?: ExperimentalPPOState
}

export interface ExperimentalNEATGenomeData
  extends Omit<NEATGenomeData, 'factoryOptions'> {
  factoryOptions: ExperimentalNEATGenomeFactoryOptions
}
