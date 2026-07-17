import type {
  GenomeUpdate,
  OwnedGradient,
  WritebackPayload,
} from '@neat-evolution/core'
import type { StaticExecutor } from '../../Executor.js'

export interface TrainableExecutor extends StaticExecutor {
  forward(inputs: number[] | Float64Array): Float64Array
  backward(outputErrors: Float64Array, learningRate: number): void
  getUpdatedActions(): WritebackPayload
  getWeightGradients(): Float64Array
  /** Stable direct-owner gradients. Indirect adapters expose owner gradients separately. */
  getOwnedGradients(): OwnedGradient[]
  /** Versioned inheritable update for a genome-backed direct phenotype. */
  getGenomeUpdate?(): GenomeUpdate
  createSnapshot(): StaticExecutor
  /** Internal transaction support for generator-owned executors. */
  createParameterSnapshot?(): TrainableParameterSnapshot
  /** Internal transaction support for generator-owned executors. */
  restoreParameterSnapshot?(snapshot: TrainableParameterSnapshot): void

  /**
   * Run the forward pass to populate internal state without allocating an output.
   * Used by CPPN chaining where only the internal state is needed for gradient
   * computation — avoids ~50 output array allocations per backward step.
   */
  forwardInPlace?(inputs: number[] | Float64Array): void

  /**
   * Compute gradients and ADD them to the existing gradient accumulator
   * without updating weights. Call `applyGradients()` after accumulating
   * across all samples to apply one coherent weight update.
   *
   * Used by CPPN chaining: forward+accumulate for each coordinate,
   * then applyGradients once per substrate backward step.
   */
  accumulateBackward(outputErrors: Float64Array): void

  /**
   * Apply accumulated gradients to weights/biases and zero the accumulator.
   * Typically called after one or more `accumulateBackward()` calls.
   */
  applyGradients(learningRate: number): void

  /** Zero the gradient accumulator without applying. */
  zeroGradients(): void
}

export interface TrainableParameterSnapshot {
  weights: Float64Array
  biases: Float64Array
}
