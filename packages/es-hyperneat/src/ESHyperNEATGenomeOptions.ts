import {
  Activation,
  defaultGenomeOptions,
  type GenomeOptions,
  type InitConfig,
  type OutputActivationSpec,
} from '@neat-evolution/core'
import type { CPPNGenomeOptions } from '@neat-evolution/cppn'
import { defaultCPPNGenomeOptions } from '@neat-evolution/cppn'
import type { IOConfig } from '@neat-evolution/hyperneat'

export interface ESHyperNEATGenomeOptions
  extends GenomeOptions, CPPNGenomeOptions {
  initConfig?: InitConfig
  inputConfig: IOConfig
  outputConfig: IOConfig
  /** A region whose weights vary less than this becomes one point. Lower gives more points. */
  varianceThreshold: number
  /** A region is divided again when its weights vary more than this. Lower searches finer. */
  divisionThreshold: number
  /** How much a point has to differ from its neighbors to be kept. 0 keeps all of them. */
  bandThreshold: number
  /** The search always looks at a grid with 2^(depth - 1) points a side: 4 is 8 by 8. */
  initialSearchDepth: number
  /** The finest grid that the search may use, counted in the same way: 5 is 16 by 16. */
  maxSearchDepth: number
  /** How many more times the search goes on from the hidden points that it found. */
  iterationLevel: number
  /** Stop the search from one point after this many finds. 0 is no limit. */
  maxDiscoveries: number
  /** Keep only this many of the strongest links of a point. 0 is no limit. */
  maxOutgoing: number
  hiddenActivation: Activation
  outputActivation: OutputActivationSpec
}

export const defaultESHyperNEATGenomeOptions: ESHyperNEATGenomeOptions = {
  ...defaultGenomeOptions,
  ...defaultCPPNGenomeOptions,
  inputConfig: 'line',
  outputConfig: 'line',
  varianceThreshold: 0.2,
  divisionThreshold: 0.2,
  bandThreshold: 0.3,
  initialSearchDepth: 4,
  maxSearchDepth: 5,
  iterationLevel: 3,
  maxDiscoveries: 256,
  maxOutgoing: 32,
  hiddenActivation: Activation.Tanh,
  outputActivation: Activation.Softmax,
}
