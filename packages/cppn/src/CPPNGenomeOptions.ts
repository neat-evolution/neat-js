import {
  defaultGenomeOptions,
  type GenomeOptions,
  type OutputActivationSpec,
} from '@neat-evolution/core'

import {
  type CPPNNodeOptions,
  defaultBackpropCPPNNodeOptions,
  defaultCPPNNodeOptions,
} from './CPPNNodeOptions.js'

export interface CPPNGenomeOptions extends GenomeOptions, CPPNNodeOptions {
  /**
   * Optional explicit output schema for standalone policy/classifier CPPNs.
   * Omit it for the normal independent scalar generator-channel semantics.
   */
  standaloneOutputActivation?: OutputActivationSpec
  mutateHiddenBiasProbability?: number
  mutateHiddenBiasSize?: number
  mutateHiddenActivationProbability: number
  mutateOutputBiasProbability?: number
  mutateOutputBiasSize?: number
  mutateOutputActivationProbability: number
  padMissingOutputs: boolean
}

export const defaultCPPNGenomeOptions: CPPNGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNNodeOptions,
  mutateHiddenBiasProbability: 0.8,
  mutateHiddenBiasSize: 0.03,
  mutateHiddenActivationProbability: 0.1,
  mutateOutputBiasProbability: 0.8,
  mutateOutputBiasSize: 0.03,
  mutateOutputActivationProbability: 0.1,
  padMissingOutputs: false,
}

/** CPPN defaults for direct or generator learning with scalar backpropagation. */
export const defaultBackpropCPPNGenomeOptions: CPPNGenomeOptions = {
  ...defaultCPPNGenomeOptions,
  ...defaultBackpropCPPNNodeOptions,
}
