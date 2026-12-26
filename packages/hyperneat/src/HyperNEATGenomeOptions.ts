import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import type { CPPNGenomeOptions } from '@neat-evolution/cppn'

import { defaultPaintingCPPNOptions } from './defaultPaintingCPPNOptions.ts'
import type { Point } from './Point.ts'

export type IOConfig = 'line' | Point[]

export interface HyperNEATGenomeOptions
  extends GenomeOptions, CPPNGenomeOptions {
  hiddenActivation: Activation
  outputActivation: OutputActivationSpec
  initConfig?: InitConfig
  /** Where the inputs are. */
  inputConfig: IOConfig
  /** Where the outputs are. */
  outputConfig: IOConfig
  /** How many nodes each hidden layer has. */
  hiddenLayerSizes: number[]
  /** The hidden layers as lists of points, instead of `hiddenLayerSizes`. */
  hiddenLayers: Point[][] | null
}

export const defaultHyperNEATGenomeOptions: HyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultPaintingCPPNOptions,
  hiddenActivation: Activation.GELU,
  outputActivation: Activation.Softmax,
  inputConfig: 'line',
  outputConfig: 'line',
  hiddenLayerSizes: [8],
  hiddenLayers: null,
}
