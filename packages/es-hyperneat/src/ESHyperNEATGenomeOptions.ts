import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import type { CPPNGenomeOptions } from '@neat-evolution/cppn'
import {
  defaultPaintingCPPNOptions,
  type IOConfig,
} from '@neat-evolution/hyperneat'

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
  /**
   * Enable Link Expression Output (Verbancsics & Stanley, GECCO 2011).
   * When `true`, adds a `Leo` output (`4`) to the CPPN seeded with a geometric locality bias and
   * gates candidate link expression on `leo > leoThreshold`. Default `false`.
   */
  useLeo?: boolean
  /** Expression threshold for the `Leo` CPPN output when `useLeo` is `true`. Default `0`. */
  leoThreshold?: number
}

export const defaultESHyperNEATGenomeOptions: ESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultPaintingCPPNOptions,
  ...defaultSearchOptions,
  inputConfig: 'line',
  outputConfig: 'line',
  iterationLevel: 1,
  hiddenActivation: Activation.Tanh,
  outputActivation: Activation.Softmax,
  useLeo: false,
  leoThreshold: 0,
}
