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
   * Indirect phenotypes may chain the signal immediately or use this callback
   * to track that local substrate training occurred before projection.
   */
  chainBackward?: (gradients: Float64Array, learningRate: number) => void

  /**
   * Called by `TrainableExecutor.getUpdatedActions()` to transform the writeback.
   * Receives the trained substrate actions. HyperNEAT variants project those
   * targets into their CPPNs and return genome-shaped actions instead.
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
