import type { WritebackPayload } from '../WritebackPayload.js'
import type { PhenotypeAction } from './PhenotypeAction.js'
import type { PhenotypeCoordinateMap } from './PhenotypeCoordinateMap.js'

export interface Phenotype {
  length: number
  inputs: number[]
  outputs: number[]
  actions: PhenotypeAction[]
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
   * Chains the gradient signal through to the underlying CPPN.
   * Set by HyperNEAT `createPhenotype` when Lamarckian training is enabled.
   */
  chainBackward?: (gradients: Float64Array, learningRate: number) => void

  /**
   * Called by `TrainableExecutor.getUpdatedActions()` to transform the writeback.
   * For HyperNEAT: returns the CPPN's updated actions instead of the substrate's.
   * Indirect phenotypes must return an identity genome-shaped payload before
   * the first backward call so substrate actions can never be mistaken for
   * genome actions.
   */
  transformWriteback?: () => WritebackPayload | undefined

  /**
   * Coordinate metadata mapping substrate actions to CPPN query coordinates.
   * Populated by HyperNEAT `createPhenotype` when Lamarckian training is enabled.
   */
  coordinateMap?: PhenotypeCoordinateMap
}
