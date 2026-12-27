import { sortIndicesDescending } from './ranks.ts'
import {
  assertPositiveInt,
  type CMAESState,
  type ContinuousOptimizer,
  initVector,
  type OptimizerRNG,
  serializeBestFitness,
  updateBest,
} from './types.ts'

export const DEFAULT_FULL_COVARIANCE_MAX_DIM = 250

export interface CMAESOptions {
  /** Number of continuous parameters to optimize. */
  dim: number
  /** Initial distribution mean (defaults to all zeros). */
  initialMean?: ArrayLike<number>
  /** Initial global step size `sigma` (defaults to `0.5`). */
  initialSigma?: number
  /** Lower clamp on `sigma` (defaults to `1e-12`). */
  minSigma?: number
  /** Upper clamp on `sigma` (defaults to `1e3`). */
  maxSigma?: number
  /** Maximum dimension that uses full covariance before falling back to separable mode (defaults to `250`). */
  fullCovarianceMaxDim?: number
  /** Force separable (`sep-CMA-ES`) mode even when `dim <= fullCovarianceMaxDim`. */
  separable?: boolean
}

interface StrategyParams {
  lambda: number
  mu: number
  weights: Float64Array
  mueff: number
  cc: number
  cs: number
  c1: number
  cmu: number
  damps: number
  chiN: number
}

function buildStrategyParams(
  dim: number,
  lambda: number,
  separable: boolean
): StrategyParams {
  const mu = Math.max(1, Math.floor(lambda / 2))
  const weights = new Float64Array(mu)
  let sumW = 0
  for (let i = 0; i < mu; i++) {
    const w = Math.log(mu + 0.5) - Math.log(i + 1)
    weights[i] = w
    sumW += w
  }
  let sumW2 = 0
  for (let i = 0; i < mu; i++) {
    const w = (weights[i] ?? 0) / sumW
    weights[i] = w
    sumW2 += w * w
  }
  const mueff = 1 / sumW2
  const cc = (4 + mueff / dim) / (dim + 4 + (2 * mueff) / dim)
  const cs = (mueff + 2) / (dim + mueff + 5)
  const c1 = 2 / ((dim + 1.3) ** 2 + mueff)
  const cmuBase = (2 * (mueff - 2 + 1 / mueff)) / ((dim + 2) ** 2 + mueff)
  const cmu = Math.min(1 - c1, cmuBase)
  const damp = 1 + 2 * Math.max(0, Math.sqrt((mueff - 1) / (dim + 1)) - 1) + cs
  const chiN = Math.sqrt(dim) * (1 - 1 / (4 * dim) + 1 / (21 * dim * dim))

  if (separable) {
    // sep-CMA-ES scaling (Ros & Hansen, 2008)
    const sepScale = (dim + 2) / 3
    return {
      lambda,
      mu,
      weights,
      mueff,
      cc,
      cs,
      c1: Math.min(1, c1 * sepScale),
      cmu: Math.min(1 - Math.min(1, c1 * sepScale), cmu * sepScale),
      damps: damp,
      chiN,
    }
  }
  return { lambda, mu, weights, mueff, cc, cs, c1, cmu, damps: damp, chiN }
}

/**
 * Real symmetric eigendecomposition via cyclic Jacobi rotations.
 * Input matrix `a` (row-major `n × n`) is not mutated.
 * Returns eigenvectors as columns of row-major matrix `B` and sqrt-eigenvalues `D`.
 */
function eigenSymmetric(
  a: Float64Array,
  n: number
): { B: Float64Array; D: Float64Array } {
  const mat = Float64Array.from(a)
  // Symmetrize
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const avg = 0.5 * ((mat[i * n + j] ?? 0) + (mat[j * n + i] ?? 0))
      mat[i * n + j] = avg
      mat[j * n + i] = avg
    }
  }

  const B = new Float64Array(n * n)
  for (let i = 0; i < n; i++) B[i * n + i] = 1

  const maxSweeps = 40
  const eps = 1e-12
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOff = 0
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = mat[p * n + q] ?? 0
        const absApq = Math.abs(apq)
        if (absApq > maxOff) maxOff = absApq
        if (absApq <= eps) continue

        const app = mat[p * n + p] ?? 0
        const aqq = mat[q * n + q] ?? 0
        const tau = (aqq - app) / (2 * apq)
        const t =
          tau >= 0
            ? 1 / (tau + Math.sqrt(1 + tau * tau))
            : -1 / (-tau + Math.sqrt(1 + tau * tau))
        const c = 1 / Math.sqrt(1 + t * t)
        const s = t * c

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue
          const arp = mat[r * n + p] ?? 0
          const arq = mat[r * n + q] ?? 0
          const nextRp = c * arp - s * arq
          const nextRq = s * arp + c * arq
          mat[r * n + p] = nextRp
          mat[p * n + r] = nextRp
          mat[r * n + q] = nextRq
          mat[q * n + r] = nextRq
        }

        mat[p * n + p] = app - t * apq
        mat[q * n + q] = aqq + t * apq
        mat[p * n + q] = 0
        mat[q * n + p] = 0

        for (let r = 0; r < n; r++) {
          const brp = B[r * n + p] ?? 0
          const brq = B[r * n + q] ?? 0
          B[r * n + p] = c * brp - s * brq
          B[r * n + q] = s * brp + c * brq
        }
      }
    }
    if (maxOff <= eps) break
  }

  const D = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    D[i] = Math.sqrt(Math.max(1e-20, mat[i * n + i] ?? 0))
  }
  return { B, D }
}

/**
 * Covariance Matrix Adaptation Evolution Strategy (Hansen, 2016) with automatic
 * separable fallback (`sep-CMA-ES`, Ros & Hansen, 2008) when `dim > fullCovarianceMaxDim`
 * (default `250`).
 */
export class CMAES implements ContinuousOptimizer {
  public readonly mean: Float64Array
  public readonly best: Float64Array
  public readonly mode: 'full' | 'separable'
  public bestFitness: number
  public step: number
  public sigma: number

  private readonly dim: number
  private readonly minSigma: number
  private readonly maxSigma: number
  private readonly fullCovarianceMaxDim: number
  private readonly pc: Float64Array
  private readonly ps: Float64Array
  private readonly diagC: Float64Array
  private readonly C: Float64Array
  private B: Float64Array
  private D: Float64Array
  private eigenUpdatedAt: number
  private lastZ: Float64Array[] | undefined
  private lastY: Float64Array[] | undefined
  private lastCandidates: Float64Array[] | undefined

  constructor(options: CMAESOptions) {
    assertPositiveInt(options.dim, 'dim')
    this.dim = options.dim
    this.fullCovarianceMaxDim =
      options.fullCovarianceMaxDim ?? DEFAULT_FULL_COVARIANCE_MAX_DIM
    this.mode =
      options.separable === true || this.dim > this.fullCovarianceMaxDim
        ? 'separable'
        : 'full'
    this.mean = initVector(this.dim, options.initialMean, 0, 'initialMean')
    this.best = Float64Array.from(this.mean)
    this.bestFitness = Number.NEGATIVE_INFINITY
    this.step = 0
    this.sigma = options.initialSigma ?? 0.5
    this.minSigma = options.minSigma ?? 1e-12
    this.maxSigma = options.maxSigma ?? 1e3
    this.pc = new Float64Array(this.dim)
    this.ps = new Float64Array(this.dim)
    this.eigenUpdatedAt = 0

    if (this.mode === 'separable') {
      this.diagC = new Float64Array(this.dim)
      this.diagC.fill(1)
      this.D = new Float64Array(this.dim)
      this.D.fill(1)
      this.C = new Float64Array(0)
      this.B = new Float64Array(0)
    } else {
      this.diagC = new Float64Array(0)
      this.C = new Float64Array(this.dim * this.dim)
      this.B = new Float64Array(this.dim * this.dim)
      this.D = new Float64Array(this.dim)
      for (let i = 0; i < this.dim; i++) {
        this.C[i * this.dim + i] = 1
        this.B[i * this.dim + i] = 1
        this.D[i] = 1
      }
    }
  }

  ask(count: number, rng: OptimizerRNG): Float64Array[] {
    assertPositiveInt(count, 'count')
    const n = this.dim
    const zList: Float64Array[] = new Array(count)
    const yList: Float64Array[] = new Array(count)
    const candidates: Float64Array[] = new Array(count)

    for (let k = 0; k < count; k++) {
      const z = new Float64Array(n)
      const y = new Float64Array(n)
      const x = new Float64Array(n)
      for (let i = 0; i < n; i++) z[i] = rng.genGaussian()

      if (this.mode === 'separable') {
        for (let i = 0; i < n; i++) {
          const yi = (this.D[i] ?? 1) * (z[i] ?? 0)
          y[i] = yi
          x[i] = (this.mean[i] ?? 0) + this.sigma * yi
        }
      } else {
        for (let i = 0; i < n; i++) {
          let sum = 0
          const row = i * n
          for (let j = 0; j < n; j++) {
            sum += (this.B[row + j] ?? 0) * (this.D[j] ?? 1) * (z[j] ?? 0)
          }
          y[i] = sum
          x[i] = (this.mean[i] ?? 0) + this.sigma * sum
        }
      }

      zList[k] = z
      yList[k] = y
      candidates[k] = x
    }

    this.lastZ = zList
    this.lastY = yList
    this.lastCandidates = candidates
    return candidates
  }

  tell(fitnesses: ArrayLike<number>): void {
    const zList = this.lastZ
    const yList = this.lastY
    const candidates = this.lastCandidates
    if (
      zList === undefined ||
      yList === undefined ||
      candidates === undefined
    ) {
      throw new Error('CMAES.tell() called before ask()')
    }
    if (fitnesses.length !== candidates.length) {
      throw new Error(
        `CMAES.tell() expected ${candidates.length} fitnesses, got ${fitnesses.length}`
      )
    }

    const n = this.dim
    const lambda = candidates.length
    this.bestFitness = updateBest(
      candidates,
      fitnesses,
      this.best,
      this.bestFitness
    )

    const params = buildStrategyParams(n, lambda, this.mode === 'separable')
    const order = sortIndicesDescending(fitnesses)

    // Weighted recombination of best mu samples
    const yw = new Float64Array(n)
    const zw = new Float64Array(n)
    for (let rank = 0; rank < params.mu; rank++) {
      const idx = order[rank] ?? 0
      const w = params.weights[rank] ?? 0
      const y = yList[idx]
      const z = zList[idx]
      if (y === undefined || z === undefined) continue
      for (let i = 0; i < n; i++) {
        yw[i] = (yw[i] ?? 0) + w * (y[i] ?? 0)
        zw[i] = (zw[i] ?? 0) + w * (z[i] ?? 0)
      }
    }

    for (let i = 0; i < n; i++) {
      this.mean[i] = (this.mean[i] ?? 0) + this.sigma * (yw[i] ?? 0)
    }

    const t = this.step + 1

    // Conjugate evolution path p_s
    const csCoeff = Math.sqrt(params.cs * (2 - params.cs) * params.mueff)
    let psNormSq = 0
    if (this.mode === 'separable') {
      for (let i = 0; i < n; i++) {
        const val = (1 - params.cs) * (this.ps[i] ?? 0) + csCoeff * (zw[i] ?? 0)
        this.ps[i] = val
        psNormSq += val * val
      }
    } else {
      // C^(-1/2) * yw = B * zw
      for (let i = 0; i < n; i++) {
        let bzw = 0
        const row = i * n
        for (let j = 0; j < n; j++) {
          bzw += (this.B[row + j] ?? 0) * (zw[j] ?? 0)
        }
        const val = (1 - params.cs) * (this.ps[i] ?? 0) + csCoeff * bzw
        this.ps[i] = val
        psNormSq += val * val
      }
    }

    const psNorm = Math.sqrt(psNormSq)
    const hsigThreshold =
      (1.4 + 2 / (n + 1)) *
      params.chiN *
      Math.sqrt(1 - (1 - params.cs) ** (2 * t))
    const hsig = psNorm < hsigThreshold ? 1 : 0

    // Evolution path p_c
    const ccCoeff = Math.sqrt(params.cc * (2 - params.cc) * params.mueff)
    for (let i = 0; i < n; i++) {
      this.pc[i] =
        (1 - params.cc) * (this.pc[i] ?? 0) + hsig * ccCoeff * (yw[i] ?? 0)
    }

    // Covariance update
    const c1a = (1 - hsig) * params.cc * (2 - params.cc)
    const retain = 1 - params.c1 - params.cmu + params.c1 * c1a

    if (this.mode === 'separable') {
      for (let i = 0; i < n; i++) {
        const pci = this.pc[i] ?? 0
        let rankMu = 0
        for (let rank = 0; rank < params.mu; rank++) {
          const idx = order[rank] ?? 0
          const w = params.weights[rank] ?? 0
          const yi = yList[idx]?.[i] ?? 0
          rankMu += w * yi * yi
        }
        const nextVar = Math.max(
          1e-20,
          retain * (this.diagC[i] ?? 1) +
            params.c1 * pci * pci +
            params.cmu * rankMu
        )
        this.diagC[i] = nextVar
        this.D[i] = Math.sqrt(nextVar)
      }
    } else {
      for (let i = 0; i < n; i++) {
        const pci = this.pc[i] ?? 0
        const row = i * n
        for (let j = i; j < n; j++) {
          const pcj = this.pc[j] ?? 0
          let rankMu = 0
          for (let rank = 0; rank < params.mu; rank++) {
            const idx = order[rank] ?? 0
            const w = params.weights[rank] ?? 0
            const y = yList[idx]
            if (y === undefined) continue
            rankMu += w * (y[i] ?? 0) * (y[j] ?? 0)
          }
          const next =
            retain * (this.C[row + j] ?? 0) +
            params.c1 * pci * pcj +
            params.cmu * rankMu
          this.C[row + j] = next
          this.C[j * n + i] = next
        }
      }

      // Refresh eigendecomposition periodically
      const refreshInterval = Math.max(
        1,
        Math.floor(1 / (10 * n * (params.c1 + params.cmu)))
      )
      if (t - this.eigenUpdatedAt >= refreshInterval) {
        const { B, D } = eigenSymmetric(this.C, n)
        this.B = B
        this.D = D
        this.eigenUpdatedAt = t
      }
    }

    // Step-size adaptation (CSA)
    const nextSigma =
      this.sigma *
      Math.exp((params.cs / params.damps) * (psNorm / params.chiN - 1))
    this.sigma = Math.min(this.maxSigma, Math.max(this.minSigma, nextSigma))

    this.step = t
    this.lastZ = undefined
    this.lastY = undefined
    this.lastCandidates = undefined
  }

  toState(): CMAESState {
    return {
      type: 'cmaes',
      dim: this.dim,
      step: this.step,
      mode: this.mode,
      mean: Array.from(this.mean),
      best: Array.from(this.best),
      bestFitness: serializeBestFitness(this.bestFitness),
      sigma: this.sigma,
      minSigma: this.minSigma,
      maxSigma: this.maxSigma,
      fullCovarianceMaxDim: this.fullCovarianceMaxDim,
      pc: Array.from(this.pc),
      ps: Array.from(this.ps),
      diagC: Array.from(this.diagC),
      covariance: Array.from(this.C),
      basis: Array.from(this.B),
      scales: Array.from(this.D),
      eigenUpdatedAt: this.eigenUpdatedAt,
    }
  }

  static fromState(state: CMAESState): CMAES {
    const opt = new CMAES({
      dim: state.dim,
      initialMean: state.mean,
      initialSigma: state.sigma,
      minSigma: state.minSigma,
      maxSigma: state.maxSigma,
      fullCovarianceMaxDim: state.fullCovarianceMaxDim,
      separable: state.mode === 'separable',
    })
    opt.best.set(state.best)
    opt.bestFitness = state.bestFitness
    opt.step = state.step
    opt.pc.set(state.pc)
    opt.ps.set(state.ps)
    if (opt.mode === 'separable') {
      opt.diagC.set(state.diagC)
    } else {
      opt.C.set(state.covariance)
      opt.B.set(state.basis)
    }
    opt.D.set(state.scales)
    opt.eigenUpdatedAt = state.eigenUpdatedAt
    return opt
  }
}
