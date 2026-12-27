import { nesUtilities } from './ranks.ts'
import {
  assertPositiveInt,
  type ContinuousOptimizer,
  initScalarOrVector,
  initVector,
  type OptimizerRNG,
  serializeBestFitness,
  type SNESState,
  updateBest,
} from './types.ts'

export interface SNESOptions {
  /** Number of continuous parameters to optimize. */
  dim: number
  /** Initial distribution mean (defaults to all zeros). */
  initialMean?: ArrayLike<number>
  /** Initial per-dimension step size `sigma` (defaults to `0.5`). */
  initialSigma?: number | ArrayLike<number>
  /** Learning rate for the mean update (defaults to `1.0`). */
  meanRate?: number
  /** Learning rate for the per-dimension `sigma` update (defaults to `(3 + ln(dim)) / (5 * sqrt(dim))`). */
  sigmaRate?: number
  /** Lower clamp on `sigma` (defaults to `1e-8`). */
  minSigma?: number
  /** Upper clamp on `sigma` (defaults to `1e3`). */
  maxSigma?: number
}

/**
 * Separable Natural Evolution Strategies (Wierstra et al., 2014).
 *
 * Maintains an independent Gaussian mean and step size per dimension and updates both using
 * rank-based natural gradient utilities. Recommended default for noisy RL and game tasks.
 */
export class SNES implements ContinuousOptimizer {
  public readonly mean: Float64Array
  public readonly sigma: Float64Array
  public readonly best: Float64Array
  public bestFitness: number
  public step: number

  private readonly dim: number
  private readonly meanRate: number
  private readonly sigmaRate: number
  private readonly minSigma: number
  private readonly maxSigma: number
  private lastSamples: Float64Array[] | undefined
  private lastCandidates: Float64Array[] | undefined

  constructor(options: SNESOptions) {
    assertPositiveInt(options.dim, 'dim')
    this.dim = options.dim
    this.mean = initVector(this.dim, options.initialMean, 0, 'initialMean')
    this.sigma = initScalarOrVector(
      this.dim,
      options.initialSigma,
      0.5,
      'initialSigma'
    )
    this.best = Float64Array.from(this.mean)
    this.bestFitness = Number.NEGATIVE_INFINITY
    this.step = 0
    this.meanRate = options.meanRate ?? 1.0
    this.sigmaRate =
      options.sigmaRate ??
      Math.min(1, (3 + Math.log(this.dim)) / (5 * Math.sqrt(this.dim)))
    this.minSigma = options.minSigma ?? 1e-8
    this.maxSigma = options.maxSigma ?? 1e3
  }

  ask(count: number, rng: OptimizerRNG): Float64Array[] {
    assertPositiveInt(count, 'count')
    const samples: Float64Array[] = new Array(count)
    const candidates: Float64Array[] = new Array(count)
    for (let k = 0; k < count; k++) {
      const z = new Float64Array(this.dim)
      const x = new Float64Array(this.dim)
      for (let i = 0; i < this.dim; i++) {
        const g = rng.genGaussian()
        z[i] = g
        x[i] = (this.mean[i] ?? 0) + (this.sigma[i] ?? 0) * g
      }
      samples[k] = z
      candidates[k] = x
    }
    this.lastSamples = samples
    this.lastCandidates = candidates
    return candidates
  }

  tell(fitnesses: ArrayLike<number>): void {
    const samples = this.lastSamples
    const candidates = this.lastCandidates
    if (samples === undefined || candidates === undefined) {
      throw new Error('SNES.tell() called before ask()')
    }
    if (fitnesses.length !== samples.length) {
      throw new Error(
        `SNES.tell() expected ${samples.length} fitnesses, got ${fitnesses.length}`
      )
    }

    this.bestFitness = updateBest(
      candidates,
      fitnesses,
      this.best,
      this.bestFitness
    )
    const utilities = nesUtilities(fitnesses)
    const gradMean = new Float64Array(this.dim)
    const gradSigma = new Float64Array(this.dim)

    for (let k = 0; k < samples.length; k++) {
      const u = utilities[k] ?? 0
      if (u === 0) continue
      const z = samples[k]
      if (z === undefined) continue
      for (let i = 0; i < this.dim; i++) {
        const zi = z[i] ?? 0
        gradMean[i] = (gradMean[i] ?? 0) + u * zi
        gradSigma[i] = (gradSigma[i] ?? 0) + u * (zi * zi - 1)
      }
    }

    for (let i = 0; i < this.dim; i++) {
      const sigma = this.sigma[i] ?? 0
      this.mean[i] =
        (this.mean[i] ?? 0) + this.meanRate * sigma * (gradMean[i] ?? 0)
      const nextSigma =
        sigma * Math.exp(0.5 * this.sigmaRate * (gradSigma[i] ?? 0))
      this.sigma[i] = Math.min(
        this.maxSigma,
        Math.max(this.minSigma, nextSigma)
      )
    }

    this.step++
    this.lastSamples = undefined
    this.lastCandidates = undefined
  }

  toState(): SNESState {
    return {
      type: 'snes',
      dim: this.dim,
      step: this.step,
      mean: Array.from(this.mean),
      sigma: Array.from(this.sigma),
      best: Array.from(this.best),
      bestFitness: serializeBestFitness(this.bestFitness),
      meanRate: this.meanRate,
      sigmaRate: this.sigmaRate,
      minSigma: this.minSigma,
      maxSigma: this.maxSigma,
    }
  }

  static fromState(state: SNESState): SNES {
    const opt = new SNES({
      dim: state.dim,
      initialMean: state.mean,
      initialSigma: state.sigma,
      meanRate: state.meanRate,
      sigmaRate: state.sigmaRate,
      minSigma: state.minSigma,
      maxSigma: state.maxSigma,
    })
    opt.best.set(state.best)
    opt.bestFitness = state.bestFitness
    opt.step = state.step
    return opt
  }
}
