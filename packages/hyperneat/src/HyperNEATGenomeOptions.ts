import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import {
  type CPPNGenomeOptions,
  defaultCPPNGenomeOptions,
} from '@neat-evolution/cppn'

import type { Point } from './Point.ts'

export type IOConfig = 'line' | Point[]

export interface HyperNEATGenomeOptions
  extends GenomeOptions, CPPNGenomeOptions {
  /** A painted weight below this makes no link. */
  weightThreshold: number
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
  ...defaultCPPNGenomeOptions,
  weightThreshold: 0.1,
  hiddenActivation: Activation.GELU,
  outputActivation: Activation.Softmax,
  inputConfig: 'line',
  outputConfig: 'line',
  hiddenLayerSizes: [8],
  hiddenLayers: null,
}
