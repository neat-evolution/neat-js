import type {
  GenomeUpdate,
  OwnedGradient,
  OwnedParameterValue,
  PhenotypeAction,
} from '@neat-evolution/core'
import type { StaticExecutor } from '../../Executor.js'

export interface RedevelopedExecutorCandidate {
  id: string
  executor: StaticExecutor
  update: GenomeUpdate
}

export type BatchOutputGradient = (
  output: Float64Array,
  sampleIndex: number,
  outputGradients: Float64Array
) => number

export interface SoftmaxTrainingOutput {
  output: Float64Array
  /** Output-aligned log probabilities. Non-softmax positions are `NaN`. */
  logProbabilities: Float64Array
}

export interface DevelopmentEpochMetrics {
  generatorVersion?: number
  materializedVersion?: number
  initialMaterializationCount?: number
  numericRefreshCount: number
  numericRefreshCacheHitCount?: number
  fullRedevelopmentCount: number
  zeroGradientUpdateCount: number
  zeroDisplacementUpdateCount: number
  numericRefreshTimeMs?: number
  fullRedevelopmentTimeMs?: number
  fixedNodeCount?: number
  fixedActionCount?: number
  fixedLinkCount?: number
  fixedLinkQueryCount?: number
  fixedNodeQueryCount?: number
  fixedOwnerCount?: number
  fixedOwnedParameterCount?: number
  activeOwnerCount?: number
  redevelopedNodeCount?: number
  redevelopedActionCount?: number
  redevelopedLinkCount?: number
  redevelopedLinkQueryCount?: number
  redevelopedNodeQueryCount?: number
  redevelopedOwnerCount?: number
  redevelopedOwnedParameterCount?: number
  addedOwnerCount?: number
  removedOwnerCount?: number
  addedOwnedParameterCount?: number
  removedOwnedParameterCount?: number
  fixedTopologyHash?: string
  redevelopedTopologyHash?: string
  fixedQueryMapHash?: string
  redevelopedQueryMapHash?: string
  addedNodeCount?: number
  removedNodeCount?: number
  addedLinkCount?: number
  removedLinkCount?: number
  expressionFlipCount?: number
}

export interface TrainableExecutor extends StaticExecutor {
  forward(inputs: number[] | Float64Array): Float64Array
  /** Stable categorical training context without changing ordinary forward output. */
  forwardWithSoftmaxContext?(
    inputs: number[] | Float64Array
  ): SoftmaxTrainingOutput
  backward(outputErrors: Float64Array, learningRate: number): void
  /** Current executor parameter values in executable action form. */
  getParameterActions(): PhenotypeAction[]
  getWeightGradients(): Float64Array
  /** Complete, fixed owned-parameter manifest for this topology epoch. */
  getOwnedParameters(): OwnedParameterValue[]
  /** Stable direct-owner gradients. Indirect adapters expose owner gradients separately. */
  getOwnedGradients(): OwnedGradient[]
  /**
   * Apply a stable owned gradient set. This is the optimizer boundary: callers
   * may inspect and transform `getOwnedGradients()` before applying it.
   */
  applyOwnedGradients(
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): void
  /** Versioned inheritable update for a genome-backed direct phenotype. */
  getGenomeUpdate?(): GenomeUpdate
  /** Whether owned parameter content differs from the start of this lifetime. */
  hasParameterChanges?(): boolean
  createSnapshot(): StaticExecutor
  /** Freeze the learned direct model or fully redevelop an indirect model. */
  createRedevelopedCandidate(): RedevelopedExecutorCandidate
  getDevelopmentMetrics(): DevelopmentEpochMetrics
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
   * Accumulate derivatives where softmax-group entries are already dL/dlogit.
   * Non-softmax entries retain the ordinary dL/dactivated-output convention.
   */
  accumulateBackwardFromSoftmaxLogits?(outputErrors: Float64Array): void

  /**
   * Fused, allocation-stable forward/loss-gradient/backward accumulation.
   * Samples are traversed in ascending index order and gradients are added to
   * the current accumulator. Returns the summed callback loss.
   */
  accumulateBatchGradients?(
    inputs: ReadonlyArray<number[] | Float64Array>,
    start: number,
    end: number,
    outputGradient: BatchOutputGradient
  ): number

  /**
   * Apply accumulated gradients through the owned-parameter boundary and zero
   * the accumulator. Typically called after one or more
   * `accumulateBackward()` calls.
   */
  applyGradients(learningRate: number): void

  /** Zero the gradient accumulator without applying. */
  zeroGradients(): void
}

export interface TrainableParameterSnapshot {
  weights: Float64Array
  biases: Float64Array
}
