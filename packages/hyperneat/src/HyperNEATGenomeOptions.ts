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
   * Override the learning rate used to project a trained substrate into its
   * CPPN. Defaults to the most recent substrate learning rate.
   */
  cppnLearningRate?: number
  /** Maximum full-batch CPPN projection epochs per writeback. @default 100 */
  cppnProjectionEpochs?: number
  /** Stop CPPN projection once coordinate MSE reaches this. @default 1e-6 */
  cppnProjectionTolerance?: number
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
  cppnProjectionEpochs: 100,
  cppnProjectionTolerance: 1e-6,
}
