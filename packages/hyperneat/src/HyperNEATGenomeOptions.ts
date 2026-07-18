import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import {
  type CPPNGenomeOptions,
  defaultBackpropCPPNGenomeOptions,
  defaultCPPNGenomeOptions,
} from '@neat-evolution/cppn'

import type { Point } from './Point.js'

export type IOConfig = 'line' | Point[]

export interface HyperNEATGenomeOptions
  extends GenomeOptions,
    CPPNGenomeOptions {
  enableBackprop?: boolean
  weightThreshold: number
  hiddenActivation: Activation
  outputActivation: OutputActivationSpec
  initConfig?: InitConfig
  inputConfig: IOConfig
  outputConfig: IOConfig
  hiddenLayerSizes: number[]
  hiddenLayers: Point[][] | null
  /** ES-HyperNEAT */
  resolution: number
  /**
   * Multiplier applied to the optimizer/executor learning rate at the CPPN
   * boundary. Defaults to 1.
   */
  cppnLearningRate?: number
}

export const defaultHyperNEATGenomeOptions: HyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNGenomeOptions,
  weightThreshold: 0.1,
  hiddenActivation: Activation.None,
  outputActivation: Activation.Softmax,
  inputConfig: 'line',
  outputConfig: 'line',
  hiddenLayerSizes: [4, 4],
  hiddenLayers: null,
  resolution: 1048576,
}

/** HyperNEAT defaults whose generator activations support repeated gradients. */
export const defaultBackpropHyperNEATGenomeOptions: HyperNEATGenomeOptions = {
  ...defaultHyperNEATGenomeOptions,
  ...defaultBackpropCPPNGenomeOptions,
  enableBackprop: true,
}
