import type { OutputActivationGroup } from '../OutputActivation.js'
import type { PhenotypeAction } from './PhenotypeAction.js'
import type { PhenotypeCoordinateMap } from './PhenotypeCoordinateMap.js'
import type { PhenotypeParameterOwnership } from './PhenotypeParameterOwnership.js'

export interface Phenotype {
  length: number
  inputs: number[]
  outputs: number[]
  actions: PhenotypeAction[]
  /** Explicitly declares who owns every mutable executable parameter. */
  parameterOwnership: PhenotypeParameterOwnership

  /**
   * Consecutive output groups from the genome configuration. This preserves
   * boundaries between adjacent groups using the same activation, notably
   * independent factors in a multi-discrete softmax policy.
   */
  outputActivationGroups?: readonly OutputActivationGroup[]
  /**
   * Whether biases are trainable during backprop. When false,
   * `TrainableExecutor.backward()` skips bias updates.
   *
   * Input-node biases are never trained because input activations represent
   * externally supplied values. Algorithms may set this to false when all
   * developed biases are fixed for the lifetime of the phenotype.
   *
   * @default true
   */
  trainableBiases?: boolean

  /**
   * Coordinate metadata mapping substrate actions to CPPN query coordinates.
   * Populated by HyperNEAT `createPhenotype` when Lamarckian training is enabled.
   */
  coordinateMap?: PhenotypeCoordinateMap
}
