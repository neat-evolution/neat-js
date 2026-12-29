import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import type { CPPNGenomeOptions } from '@neat-evolution/cppn'
import {
  defaultSearchOptions,
  type SearchOptions,
} from '@neat-evolution/es-hyperneat'
import {
  defaultPaintingCPPNOptions,
  type Point,
} from '@neat-evolution/hyperneat'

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
   * Enable Link Expression Output (Verbancsics & Stanley, GECCO 2011).
   * When `true`, adds a `Leo` output (`2`) to each node and link CPPN seeded with a geometric
   * locality bias and gates substrate link expression on `leo > leoThreshold`. Default `false`.
   */
  useLeo?: boolean
  /** Expression threshold for the `Leo` CPPN output when `useLeo` is `true`. Default `0`. */
  leoThreshold?: number
}

export const defaultDESHyperNEATGenomeOptions: DESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultPaintingCPPNOptions,
  ...defaultSearchOptions,
  hiddenActivation: Activation.Tanh,
  outputActivation: Activation.Softmax,
  inputConfig: 'line',
  outputConfig: 'line',
  mutateNodeDepthProbability: 0.1,
  mutateAllComponents: true,
  maxInputSubstrateDepth: 0,
  maxOutputSubstrateDepth: 0,
  maxHiddenSubstrateDepth: 5,
  enableIdentityMapping: true,
  staticSubstrateDepth: -1,
  useLeo: false,
  leoThreshold: 0,
}
