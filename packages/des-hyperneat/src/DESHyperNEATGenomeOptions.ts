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
import {
  defaultSearchOptions,
  type SearchOptions,
} from '@neat-evolution/es-hyperneat'
import type { Point } from '@neat-evolution/hyperneat'

export type IOConfig = 'line' | 'separate' | Point[][]

export interface DESHyperNEATGenomeOptions
  extends GenomeOptions, CPPNGenomeOptions, SearchOptions {
  initConfig?: InitConfig
  /** Where the inputs are. `'separate'` gives each one a node of its own. */
  inputConfig: IOConfig
  /** Where the outputs are. `'separate'` gives each one a node of its own. */
  outputConfig: IOConfig
  hiddenActivation: Activation
  outputActivation: OutputActivationSpec
  /** The chance that a mutation gives one node an inner layer more or less. */
  mutateNodeDepthProbability: number
  /** Mutate the CPPNs of all nodes and links. `false` picks about three of each. */
  mutateAllComponents: boolean
  /** How many inner layers an input node may have. */
  maxInputSubstrateDepth: number
  /** How many inner layers an output node may have. */
  maxOutputSubstrateDepth: number
  /** How many inner layers a hidden node may have. */
  maxHiddenSubstrateDepth: number
  /** A new link starts by copying its input to the same place. */
  enableIdentityMapping: boolean
  /** Give every hidden node this many inner layers. -1 lets the number evolve. */
  staticSubstrateDepth: number
  /**
   * Whether the substrate phenotype should include biases from the CPPN
   * bias output channel. DES-HyperNEAT defaults to false (matching the
   * original paper). When true, every non-external substrate point gets its
   * topology node's scalar bias plus the bias output from that topology node's
   * CPPN. Incoming topology-link CPPNs only own inter-substrate weights and
   * never own node biases. External input nodes remain unbiased.
   *
   * @default false
   */
  useBias?: boolean
}

export const defaultDESHyperNEATGenomeOptions: DESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNGenomeOptions,
  ...defaultSearchOptions,
  hiddenActivation: Activation.Tanh,
  outputActivation: Activation.Softmax,
  useBias: false,
  inputConfig: 'line',
  outputConfig: 'line',
  mutateNodeDepthProbability: 0.1,
  mutateAllComponents: true,
  maxInputSubstrateDepth: 0,
  maxOutputSubstrateDepth: 0,
  maxHiddenSubstrateDepth: 5,
  enableIdentityMapping: true,
  staticSubstrateDepth: -1,
}
