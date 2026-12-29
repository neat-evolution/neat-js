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
  /** Minimum absolute painted weight required to express a substrate link. Default `0.1`. */
  weightThreshold?: number
  /**
   * Enable Link Expression Output (Verbancsics & Stanley, GECCO 2011).
   * When `true`, adds a `Leo` output to the CPPN seeded with a geometric locality bias and
   * only expresses substrate links where `leo > leoThreshold`. Default `false`.
   */
  useLeo?: boolean
  /** Expression threshold for the `Leo` CPPN output when `useLeo` is `true`. Default `0`. */
  leoThreshold?: number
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
  weightThreshold: 0.1,
  useLeo: false,
  leoThreshold: 0,
}
