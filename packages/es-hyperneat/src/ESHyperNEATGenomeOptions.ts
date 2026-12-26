import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import type { CPPNGenomeOptions } from '@neat-evolution/cppn'
import { defaultCPPNGenomeOptions } from '@neat-evolution/cppn'
import type { IOConfig } from '@neat-evolution/hyperneat'

import {
  defaultSearchOptions,
  type SearchOptions,
} from './search/SearchOptions.ts'

export interface ESHyperNEATGenomeOptions
  extends GenomeOptions, CPPNGenomeOptions, SearchOptions {
  initConfig?: InitConfig
  /** Where the inputs are. */
  inputConfig: IOConfig
  /** Where the outputs are. */
  outputConfig: IOConfig
  /** How many more times the search goes on from the hidden points that it found. */
  iterationLevel: number
  hiddenActivation: Activation
  outputActivation: OutputActivationSpec
}

export const defaultESHyperNEATGenomeOptions: ESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNGenomeOptions,
  ...defaultSearchOptions,
  inputConfig: 'line',
  outputConfig: 'line',
  iterationLevel: 1,
  hiddenActivation: Activation.Tanh,
  outputActivation: Activation.Softmax,
}
