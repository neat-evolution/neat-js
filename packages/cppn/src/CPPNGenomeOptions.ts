import {
  defaultGenomeOptions,
  type GenomeOptions,
  type OutputActivationSpec,
} from '@neat-evolution/core'

import {
  type CPPNNodeOptions,
  defaultCPPNNodeOptions,
} from './CPPNNodeOptions.ts'

export interface CPPNGenomeOptions extends GenomeOptions, CPPNNodeOptions {
  /**
   * Optional explicit output schema for standalone CPPNs such as classifiers.
   * Omit it for the normal independent scalar generator-channel semantics.
   */
  standaloneOutputActivation?: OutputActivationSpec
  mutateHiddenActivationProbability: number
  mutateOutputActivationProbability: number
}

export const defaultCPPNGenomeOptions: CPPNGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNNodeOptions,
  mutateHiddenActivationProbability: 0.1,
  mutateOutputActivationProbability: 0.1,
}
