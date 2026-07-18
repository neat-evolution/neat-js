import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import type { CPPNGenomeOptions } from '@neat-evolution/cppn'
import {
  defaultBackpropCPPNGenomeOptions,
  defaultCPPNGenomeOptions,
} from '@neat-evolution/cppn'
import type { IOConfig } from '@neat-evolution/hyperneat'

export interface ESHyperNEATGenomeOptions
  extends GenomeOptions,
    CPPNGenomeOptions {
  enableBackprop?: boolean
  initConfig?: InitConfig
  inputConfig: IOConfig
  outputConfig: IOConfig
  varianceThreshold: number
  divisionThreshold: number
  bandThreshold: number
  initialResolution: number
  maxResolution: number
  iterationLevel: number
  resolution: number
  maxDiscoveries: number
  maxOutgoing: number
  hiddenActivation: Activation
  outputActivation: OutputActivationSpec
  maxVariance: boolean
  relativeVariance: boolean
  medianVariance: boolean
  onlyLeafVariance: boolean
  /**
   * Multiplier applied to the optimizer/executor learning rate at the CPPN
   * boundary. Defaults to 1.
   */
  cppnLearningRate?: number
}

export const defaultESHyperNEATGenomeOptions: ESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNGenomeOptions,
  inputConfig: 'line',
  outputConfig: 'line',
  varianceThreshold: 0.2,
  divisionThreshold: 0.2,
  bandThreshold: 0.3,
  initialResolution: 4,
  maxResolution: 5,
  iterationLevel: 3,
  resolution: 1048576,
  maxDiscoveries: 256,
  maxOutgoing: 32,
  hiddenActivation: Activation.None,
  outputActivation: Activation.Softmax,
  maxVariance: false,
  relativeVariance: false,
  medianVariance: false,
  onlyLeafVariance: true,
}

/** ES-HyperNEAT defaults whose generator activations support repeated gradients. */
export const defaultBackpropESHyperNEATGenomeOptions: ESHyperNEATGenomeOptions =
  {
    ...defaultESHyperNEATGenomeOptions,
    ...defaultBackpropCPPNGenomeOptions,
    enableBackprop: true,
  }
