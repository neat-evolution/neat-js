import { centeredRanks } from './ranks.ts'
import {
  assertEvenCount,
  assertPositiveInt,
  type ContinuousOptimizer,
  initScalarOrVector,
  initVector,
  type OptimizerRNG,
  type PGPEState,
  serializeBestFitness,
  updateBest,
} from './types.ts'

export interface PGPEOptions {
  /** Number of continuous parameters to optimize. */
  dim: number
  /** Initial distribution mean (defaults to all zeros). */
  initialMean?: ArrayLike<number>
  /** Initial per-dimension exploration standard deviation (defaults to `0.2`). */
  initialSigma?: number | ArrayLike<number>
  /** Step size fed into ClipUp for the mean update (defaults to `0.15`). */
  meanRate?: number
  /** Learning rate for the per-dimension `sigma` update (defaults to `0.1`). */
  sigmaRate?: number
  /** Maximum velocity magnitude for ClipUp (defaults to `2 * meanRate`). */
  maxSpeed?: number
  /** Momentum coefficient for ClipUp (defaults to `0.9`). */
  momentum?: number
  /** Maximum fractional change in each `sigma` component per step (defaults to `0.2`). */
  maxSigmaChange?: number
  /** Lower clamp on `sigma` (defaults to `1e-6`). */
  minSigma?: number
  /** Upper clamp on `sigma` (defaults to `1e3`). */
  maxSigma?: number
}

/**
 * Policy Gradients with Parameter-based Exploration + ClipUp (Sehnke et al., 2010; Toklu et al., 2020).
 *
 * Uses symmetric antithetic sampling (`mean ± sigma * z`) with centered-rank shaping, adapts
 * per-dimension exploration `sigma`, and updates the mean via ClipUp (momentum + speed clipping).
 */
export class PGPE implements ContinuousOptimizer {
  public readonly mean: Float64Array
  public readonly sigma: Float64Array
  public readonly best: Float64Array
  public bestFitness: number
  public step: number

  private readonly dim: number
  private readonly meanRate: number
  private readonly sigmaRate: number
  private readonly maxSpeed: number
  private readonly momentum: number
  private readonly maxSigmaChange: number
  private readonly minSigma: number
  private readonly maxSigma: number
  private readonly velocity: Float64Array
  private lastPerturbations: Float64Array[] | undefined
  private lastCandidates: Float64Array[] | undefined

  constructor(options: PGPEOptions) {
    assertPositiveInt(options.dim, 'dim')
    this.dim = options.dim
    this.mean = initVector(this.dim, options.initialMean, 0, 'initialMean')
    this.sigma = initScalarOrVector(
      this.dim,
      options.initialSigma,
      0.2,
      'initialSigma'
    )
    this.best = Float64Array.from(this.mean)
    this.bestFitness = Number.NEGATIVE_INFINITY
    this.step = 0
    this.meanRate = options.meanRate ?? 0.15
    this.sigmaRate = options.sigmaRate ?? 0.1
    this.maxSpeed = options.maxSpeed ?? this.meanRate * 2
    this.momentum = options.momentum ?? 0.9
    this.maxSigmaChange = options.maxSigmaChange ?? 0.2
    this.minSigma = options.minSigma ?? 1e-6
    this.maxSigma = options.maxSigma ?? 1e3
    this.velocity = new Float64Array(this.dim)
  }

  ask(count: number, rng: OptimizerRNG): Float64Array[] {
    assertEvenCount(count, 'PGPE.ask()')
    const numPairs = count / 2
    const perturbations: Float64Array[] = new Array(numPairs)
    const candidates: Float64Array[] = new Array(count)

    for (let k = 0; k < numPairs; k++) {
      const eps = new Float64Array(this.dim)
      const pos = new Float64Array(this.dim)
      const neg = new Float64Array(this.dim)
      for (let i = 0; i < this.dim; i++) {
        const delta = (this.sigma[i] ?? 0) * rng.genGaussian()
        const center = this.mean[i] ?? 0
        eps[i] = delta
        pos[i] = center + delta
        neg[i] = center - delta
      }
      perturbations[k] = eps
      candidates[2 * k] = pos
      candidates[2 * k + 1] = neg
    }

    this.lastPerturbations = perturbations
    this.lastCandidates = candidates
    return candidates
  }

  tell(fitnesses: ArrayLike<number>): void {
    const perturbations = this.lastPerturbations
    const candidates = this.lastCandidates
    if (perturbations === undefined || candidates === undefined) {
      throw new Error('PGPE.tell() called before ask()')
    }
    if (fitnesses.length !== candidates.length) {
      throw new Error(
        `PGPE.tell() expected ${candidates.length} fitnesses, got ${fitnesses.length}`
      )
    }

    this.bestFitness = updateBest(
      candidates,
      fitnesses,
      this.best,
      this.bestFitness
    )
    const ranks = centeredRanks(fitnesses)
    const numPairs = perturbations.length
    const gradMean = new Float64Array(this.dim)
    const gradSigma = new Float64Array(this.dim)

    // Baseline is the mean rank (0 for centeredRanks, kept explicit for clarity).
    let baseline = 0
    for (let i = 0; i < ranks.length; i++) baseline += ranks[i] ?? 0
    baseline /= ranks.length

    for (let k = 0; k < numPairs; k++) {
      const rPos = ranks[2 * k] ?? 0
      const rNeg = ranks[2 * k + 1] ?? 0
      const diff = (rPos - rNeg) * 0.5
      const avg = (rPos + rNeg) * 0.5 - baseline
      const eps = perturbations[k]
      if (eps === undefined) continue
      for (let i = 0; i < this.dim; i++) {
        const e = eps[i] ?? 0
        const s = this.sigma[i] ?? 0
        gradMean[i] = (gradMean[i] ?? 0) + diff * e
        gradSigma[i] =
          (gradSigma[i] ?? 0) + avg * ((e * e - s * s) / Math.max(s, 1e-12))
      }
    }

    // ClipUp mean update
    let gradNormSq = 0
    for (let i = 0; i < this.dim; i++) {
      const g = (gradMean[i] ?? 0) / numPairs
      gradMean[i] = g
      gradNormSq += g * g
    }
    const gradNorm = Math.sqrt(gradNormSq)
    if (gradNorm > 0) {
      const stepScale = this.meanRate / gradNorm
      let velNormSq = 0
      for (let i = 0; i < this.dim; i++) {
        const v =
          this.momentum * (this.velocity[i] ?? 0) +
          stepScale * (gradMean[i] ?? 0)
        this.velocity[i] = v
        velNormSq += v * v
      }
      const velNorm = Math.sqrt(velNormSq)
      const clip = velNorm > this.maxSpeed ? this.maxSpeed / velNorm : 1
      for (let i = 0; i < this.dim; i++) {
        const v = (this.velocity[i] ?? 0) * clip
        this.velocity[i] = v
        this.mean[i] = (this.mean[i] ?? 0) + v
      }
    }

    // Clamped per-dimension sigma update
    for (let i = 0; i < this.dim; i++) {
      const s = this.sigma[i] ?? 0
      const rawDelta = this.sigmaRate * ((gradSigma[i] ?? 0) / numPairs)
      const maxDelta = this.maxSigmaChange * s
      const delta = Math.max(-maxDelta, Math.min(maxDelta, rawDelta))
      this.sigma[i] = Math.min(
        this.maxSigma,
        Math.max(this.minSigma, s + delta)
      )
    }

    this.step++
    this.lastPerturbations = undefined
    this.lastCandidates = undefined
  }

  toState(): PGPEState {
    return {
      type: 'pgpe',
      dim: this.dim,
      step: this.step,
      mean: Array.from(this.mean),
      sigma: Array.from(this.sigma),
      best: Array.from(this.best),
      bestFitness: serializeBestFitness(this.bestFitness),
      meanRate: this.meanRate,
      sigmaRate: this.sigmaRate,
      maxSpeed: this.maxSpeed,
      momentum: this.momentum,
      maxSigmaChange: this.maxSigmaChange,
      minSigma: this.minSigma,
      maxSigma: this.maxSigma,
      velocity: Array.from(this.velocity),
    }
  }

  static fromState(state: PGPEState): PGPE {
    const opt = new PGPE({
      dim: state.dim,
      initialMean: state.mean,
      initialSigma: state.sigma,
      meanRate: state.meanRate,
      sigmaRate: state.sigmaRate,
      maxSpeed: state.maxSpeed,
      momentum: state.momentum,
      maxSigmaChange: state.maxSigmaChange,
      minSigma: state.minSigma,
      maxSigma: state.maxSigma,
    })
    opt.best.set(state.best)
    opt.bestFitness = state.bestFitness
    opt.step = state.step
    opt.velocity.set(state.velocity)
    return opt
  }
}
