import type { OutputActivationGroup } from '../OutputActivation.js'
import type { WritebackPayload } from '../WritebackPayload.js'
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
   * Called after `TrainableExecutor.backward()` computes substrate gradients.
   * Legacy phenotypes may use this after the executor's local parameter update.
   * Generator-owned phenotypes should use `synchronizeBackward` instead.
   */
  chainBackward?: (gradients: Float64Array, learningRate: number) => void

  /**
   * Generator-primary backward hook for indirect phenotypes. It receives the
   * substrate gradients, updates the owning generators, and returns substrate
   * actions regenerated exactly from those updated generators. When present,
   * the executor does not apply an independent local parameter update.
   */
  synchronizeBackward?: (
    gradients: Float64Array,
    learningRate: number
  ) => PhenotypeAction[]

  /**
   * Called by `TrainableExecutor.getUpdatedActions()` to transform the writeback.
   * Receives the current substrate actions. Indirect algorithms return the
   * updated generator actions instead of substrate-shaped actions.
   * Indirect phenotypes must return an identity genome-shaped payload before
   * the first backward call so substrate actions can never be mistaken for
   * genome actions.
   */
  transformWriteback?: (
    trainedActions: PhenotypeAction[]
  ) => WritebackPayload | undefined

  /**
   * Coordinate metadata mapping substrate actions to CPPN query coordinates.
   * Populated by HyperNEAT `createPhenotype` when Lamarckian training is enabled.
   */
  coordinateMap?: PhenotypeCoordinateMap
}
