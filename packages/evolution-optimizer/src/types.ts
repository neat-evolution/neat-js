/**
 * Minimal RNG interface required by continuous optimizers.
 * Structurally compatible with `RNG` from `@neat-evolution/utils`.
 */
export interface OptimizerRNG {
  /** Standard normal (Gaussian) variate `N(0, 1)`. */
  genGaussian: () => number
}

/** Discriminated union of serializable optimizer checkpoint states. */
export type OptimizerState =
  | SNESState
  | AntitheticESState
  | PGPEState
  | CMAESState

/** Base serialized fields shared by all optimizer states. */
export interface BaseOptimizerState {
  dim: number
  step: number
  mean: number[]
  best: number[]
  bestFitness: number
}

export interface SNESState extends BaseOptimizerState {
  type: 'snes'
  sigma: number[]
  meanRate: number
  sigmaRate: number
  minSigma: number
  maxSigma: number
}

export interface AntitheticESState extends BaseOptimizerState {
  type: 'antithetic-es'
  sigma: number
  learningRate: number
  beta1: number
  beta2: number
  epsilon: number
  weightDecay: number
  sigmaDecay: number
  minSigma: number
  m: number[]
  v: number[]
}

export interface PGPEState extends BaseOptimizerState {
  type: 'pgpe'
  sigma: number[]
  meanRate: number
  sigmaRate: number
  maxSpeed: number
  momentum: number
  maxSigmaChange: number
  minSigma: number
  maxSigma: number
  velocity: number[]
}

export interface CMAESState extends BaseOptimizerState {
  type: 'cmaes'
  mode: 'full' | 'separable'
  sigma: number
  minSigma: number
  maxSigma: number
  fullCovarianceMaxDim: number
  pc: number[]
  ps: number[]
  /** Diagonal variance for separable mode, or empty in full mode. */
  diagC: number[]
  /** Flattened row-major covariance matrix `C` for full mode, or empty in separable mode. */
  covariance: number[]
  /** Flattened row-major eigenvector matrix `B` for full mode, or empty in separable mode. */
  basis: number[]
  /** Standard deviations (eigenvalue square roots) `D`. */
  scales: number[]
  /** Last step eigendecomposition was refreshed. */
  eigenUpdatedAt: number
}

/**
 * Ask-tell interface for zero-dependency, deterministic continuous black-box optimizers.
 *
 * All optimizers maximize fitness (higher is better) and require no external dependencies.
 * Pass a seeded RNG (for example `createRNG(seed)` from `@neat-evolution/utils`) to `ask()`
 * for reproducible runs.
 */
export interface ContinuousOptimizer {
  /** Current distribution mean / search center. */
  readonly mean: Float64Array
  /** Best candidate vector seen across all `tell()` calls. */
  readonly best: Float64Array
  /** Best fitness score seen so far (`-Infinity` before the first `tell()`). */
  readonly bestFitness: number
  /** Number of completed `tell()` updates. */
  readonly step: number
  /** Sample `count` candidate parameter vectors using `rng`. */
  ask: (count: number, rng: OptimizerRNG) => Float64Array[]
  /** Update internal distribution state using fitnesses aligned with the last `ask()`. */
  tell: (fitnesses: ArrayLike<number>) => void
  /** Serialize internal state into a plain JSON-safe object for checkpointing. */
  toState: () => OptimizerState
}

export function assertPositiveInt(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer, got ${value}`)
  }
}

export function assertEvenCount(count: number, name: string): void {
  if (!Number.isInteger(count) || count < 2 || count % 2 !== 0) {
    throw new Error(`${name} requires an even count >= 2, got ${count}`)
  }
}

export function initVector(
  dim: number,
  initial: ArrayLike<number> | undefined,
  fill: number,
  name: string
): Float64Array {
  if (initial == null) {
    const vec = new Float64Array(dim)
    if (fill !== 0) vec.fill(fill)
    return vec
  }
  if (initial.length !== dim) {
    throw new Error(
      `${name} length ${initial.length} does not match dim ${dim}`
    )
  }
  return Float64Array.from(initial)
}

export function initScalarOrVector(
  dim: number,
  value: number | ArrayLike<number> | undefined,
  fallback: number,
  name: string
): Float64Array {
  if (value == null) {
    const vec = new Float64Array(dim)
    vec.fill(fallback)
    return vec
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`${name} must be finite and > 0, got ${value}`)
    }
    const vec = new Float64Array(dim)
    vec.fill(value)
    return vec
  }
  if (value.length !== dim) {
    throw new Error(`${name} length ${value.length} does not match dim ${dim}`)
  }
  return Float64Array.from(value)
}

export function serializeBestFitness(bestFitness: number): number {
  return Number.isFinite(bestFitness) ? bestFitness : Number.NEGATIVE_INFINITY
}

export function updateBest(
  candidates: readonly Float64Array[],
  fitnesses: ArrayLike<number>,
  best: Float64Array,
  currentBestFitness: number
): number {
  let bestFitness = currentBestFitness
  for (let i = 0; i < candidates.length; i++) {
    const f = fitnesses[i]
    const candidate = candidates[i]
    if (f === undefined || candidate === undefined) continue
    if (f > bestFitness) {
      bestFitness = f
      best.set(candidate)
    }
  }
  return bestFitness
}
