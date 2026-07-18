import type { GenomeOptions, InitConfig } from '@neat-evolution/core'
import { defaultGenomeOptions } from '@neat-evolution/core'
import {
  type CPPNGenomeOptions,
  defaultBackpropCPPNGenomeOptions,
  defaultCPPNGenomeOptions,
} from '@neat-evolution/cppn'
import {
  defaultESHyperNEATGenomeOptions,
  type ESHyperNEATGenomeOptions,
} from '@neat-evolution/es-hyperneat'
import type { Point } from '@neat-evolution/hyperneat'

export type IOConfig = 'line' | 'separate' | Point[][]

export interface DESHyperNEATGenomeOptions
  extends GenomeOptions,
    CPPNGenomeOptions,
    Omit<ESHyperNEATGenomeOptions, 'inputConfig' | 'outputConfig'> {
  enableBackprop?: boolean
  singleCPPNState: boolean
  initConfig?: InitConfig
  inputConfig: IOConfig
  outputConfig: IOConfig
  mutateNodeDepthProbability: number
  mutateAllComponents: boolean
  maxInputSubstrateDepth: number
  maxOutputSubstrateDepth: number
  maxHiddenSubstrateDepth: number
  enableIdentityMapping: boolean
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
  /**
   * Multiplier applied to the optimizer/executor learning rate when training
   * owning CPPNs and topology parameters. Defaults to 1.
   */
  cppnLearningRate?: number
}

export const defaultDESHyperNEATGenomeOptions: DESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNGenomeOptions,
  ...defaultESHyperNEATGenomeOptions,
  useBias: false,
  mutateHiddenBiasProbability: 0,
  mutateOutputBiasProbability: 0,
  singleCPPNState: false,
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

export const defaultBackpropDESHyperNEATGenomeOptions: DESHyperNEATGenomeOptions =
  {
    ...defaultDESHyperNEATGenomeOptions,
    ...defaultBackpropCPPNGenomeOptions,
    enableBackprop: true,
    useBias: true,
  }
