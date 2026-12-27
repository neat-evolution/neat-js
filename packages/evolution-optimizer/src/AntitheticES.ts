import { centeredRanks } from './ranks.ts'
import {
  type AntitheticESState,
  assertEvenCount,
  assertPositiveInt,
  type ContinuousOptimizer,
  initVector,
  type OptimizerRNG,
  serializeBestFitness,
  updateBest,
} from './types.ts'

export interface AntitheticESOptions {
  /** Number of continuous parameters to optimize. */
  dim: number
  /** Initial distribution mean (defaults to all zeros). */
  initialMean?: ArrayLike<number>
  /** Exploration standard deviation `sigma` (defaults to `0.1`). */
  sigma?: number
  /** Adam learning rate (defaults to `0.05`). */
  learningRate?: number
  /** Adam first-moment decay (defaults to `0.9`). */
  beta1?: number
  /** Adam second-moment decay (defaults to `0.999`). */
  beta2?: number
  /** Adam numerical stability epsilon (defaults to `1e-8`). */
  epsilon?: number
  /** L2 weight decay applied to the mean before the Adam step (defaults to `0`). */
  weightDecay?: number
  /** Multiplicative decay applied to `sigma` each step (defaults to `1.0`). */
  sigmaDecay?: number
  /** Minimum `sigma` after decay (defaults to `1e-6`). */
  minSigma?: number
}

/**
 * OpenAI-style Antithetic Evolution Strategies with centered rank normalization and Adam
 * (Salimans et al., 2017).
 *
 * Samples mirror pairs `mean ± sigma * ε` to cancel first-order variance, shapes fitnesses with
 * centered ranks in `[-0.5, 0.5]`, and applies an Adam ascent step.
 */
export class AntitheticES implements ContinuousOptimizer {
  public readonly mean: Float64Array
  public readonly best: Float64Array
  public bestFitness: number
  public step: number
  public sigma: number

  private readonly dim: number
  private readonly learningRate: number
  private readonly beta1: number
  private readonly beta2: number
  private readonly epsilon: number
  private readonly weightDecay: number
  private readonly sigmaDecay: number
  private readonly minSigma: number
  private readonly m: Float64Array
  private readonly v: Float64Array
  private lastNoise: Float64Array[] | undefined
  private lastCandidates: Float64Array[] | undefined

  constructor(options: AntitheticESOptions) {
    assertPositiveInt(options.dim, 'dim')
    this.dim = options.dim
    this.mean = initVector(this.dim, options.initialMean, 0, 'initialMean')
    this.best = Float64Array.from(this.mean)
    this.bestFitness = Number.NEGATIVE_INFINITY
    this.step = 0
    this.sigma = options.sigma ?? 0.1
    this.learningRate = options.learningRate ?? 0.05
    this.beta1 = options.beta1 ?? 0.9
    this.beta2 = options.beta2 ?? 0.999
    this.epsilon = options.epsilon ?? 1e-8
    this.weightDecay = options.weightDecay ?? 0
    this.sigmaDecay = options.sigmaDecay ?? 1.0
    this.minSigma = options.minSigma ?? 1e-6
    this.m = new Float64Array(this.dim)
    this.v = new Float64Array(this.dim)
  }

  ask(count: number, rng: OptimizerRNG): Float64Array[] {
    assertEvenCount(count, 'AntitheticES.ask()')
    const numPairs = count / 2
    const noise: Float64Array[] = new Array(numPairs)
    const candidates: Float64Array[] = new Array(count)

    for (let k = 0; k < numPairs; k++) {
      const eps = new Float64Array(this.dim)
      const pos = new Float64Array(this.dim)
      const neg = new Float64Array(this.dim)
      for (let i = 0; i < this.dim; i++) {
        const g = rng.genGaussian()
        const center = this.mean[i] ?? 0
        const delta = this.sigma * g
        eps[i] = g
        pos[i] = center + delta
        neg[i] = center - delta
      }
      noise[k] = eps
      candidates[2 * k] = pos
      candidates[2 * k + 1] = neg
    }

    this.lastNoise = noise
    this.lastCandidates = candidates
    return candidates
  }

  tell(fitnesses: ArrayLike<number>): void {
    const noise = this.lastNoise
    const candidates = this.lastCandidates
    if (noise === undefined || candidates === undefined) {
      throw new Error('AntitheticES.tell() called before ask()')
    }
    if (fitnesses.length !== candidates.length) {
      throw new Error(
        `AntitheticES.tell() expected ${candidates.length} fitnesses, got ${fitnesses.length}`
      )
    }

    this.bestFitness = updateBest(
      candidates,
      fitnesses,
      this.best,
      this.bestFitness
    )
    const ranks = centeredRanks(fitnesses)
    const numPairs = noise.length
    const scale = 1 / (candidates.length * this.sigma)
    const grad = new Float64Array(this.dim)

    for (let k = 0; k < numPairs; k++) {
      const rPos = ranks[2 * k] ?? 0
      const rNeg = ranks[2 * k + 1] ?? 0
      const diff = rPos - rNeg
      if (diff === 0) continue
      const eps = noise[k]
      if (eps === undefined) continue
      for (let i = 0; i < this.dim; i++) {
        grad[i] = (grad[i] ?? 0) + diff * (eps[i] ?? 0)
      }
    }

    const t = this.step + 1
    const bc1 = 1 - this.beta1 ** t
    const bc2 = 1 - this.beta2 ** t

    for (let i = 0; i < this.dim; i++) {
      const center = this.mean[i] ?? 0
      const g = (grad[i] ?? 0) * scale - this.weightDecay * center
      const m = this.beta1 * (this.m[i] ?? 0) + (1 - this.beta1) * g
      const v = this.beta2 * (this.v[i] ?? 0) + (1 - this.beta2) * g * g
      this.m[i] = m
      this.v[i] = v
      const mHat = m / bc1
      const vHat = v / bc2
      this.mean[i] =
        center + (this.learningRate * mHat) / (Math.sqrt(vHat) + this.epsilon)
    }

    this.sigma = Math.max(this.minSigma, this.sigma * this.sigmaDecay)
    this.step = t
    this.lastNoise = undefined
    this.lastCandidates = undefined
  }

  toState(): AntitheticESState {
    return {
      type: 'antithetic-es',
      dim: this.dim,
      step: this.step,
      mean: Array.from(this.mean),
      best: Array.from(this.best),
      bestFitness: serializeBestFitness(this.bestFitness),
      sigma: this.sigma,
      learningRate: this.learningRate,
      beta1: this.beta1,
      beta2: this.beta2,
      epsilon: this.epsilon,
      weightDecay: this.weightDecay,
      sigmaDecay: this.sigmaDecay,
      minSigma: this.minSigma,
      m: Array.from(this.m),
      v: Array.from(this.v),
    }
  }

  static fromState(state: AntitheticESState): AntitheticES {
    const opt = new AntitheticES({
      dim: state.dim,
      initialMean: state.mean,
      sigma: state.sigma,
      learningRate: state.learningRate,
      beta1: state.beta1,
      beta2: state.beta2,
      epsilon: state.epsilon,
      weightDecay: state.weightDecay,
      sigmaDecay: state.sigmaDecay,
      minSigma: state.minSigma,
    })
    opt.best.set(state.best)
    opt.bestFitness = state.bestFitness
    opt.step = state.step
    opt.m.set(state.m)
    opt.v.set(state.v)
    return opt
  }
}
