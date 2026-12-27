import { describe, expect, it } from 'vite-plus/test'

import {
  AntitheticES,
  centeredRanks,
  CMAES,
  type ContinuousOptimizer,
  fromState,
  nesUtilities,
  type OptimizerRNG,
  PGPE,
  SNES,
} from '../src/index.ts'

/** Deterministic Mulberry32 + Box-Muller RNG for zero-dependency unit tests. */
function makeRng(seed: number): OptimizerRNG {
  let state = seed >>> 0
  const nextUniform = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000
  }
  return {
    genGaussian: () => {
      const u1 = Math.max(1e-12, nextUniform())
      const u2 = nextUniform()
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    },
  }
}

function sphere(w: Float64Array, target: readonly number[]): number {
  let sum = 0
  for (let i = 0; i < w.length; i++) {
    const d = (w[i] ?? 0) - (target[i] ?? 0)
    sum += d * d
  }
  return -sum
}

const factories: Array<{
  name: string
  create: (dim: number) => ContinuousOptimizer
  popSize: number
}> = [
  {
    name: 'SNES',
    create: (dim) => new SNES({ dim, initialSigma: 0.6 }),
    popSize: 20,
  },
  {
    name: 'AntitheticES',
    create: (dim) => new AntitheticES({ dim, sigma: 0.2, learningRate: 0.12 }),
    popSize: 20,
  },
  {
    name: 'PGPE',
    create: (dim) =>
      new PGPE({ dim, initialSigma: 0.4, meanRate: 0.15, maxSpeed: 0.3 }),
    popSize: 20,
  },
  {
    name: 'CMAES',
    create: (dim) => new CMAES({ dim, initialSigma: 0.6 }),
    popSize: 20,
  },
]

describe('rank shaping utilities', () => {
  it('computes centered ranks in [-0.5, 0.5] and averages ties', () => {
    const ranks = centeredRanks([10, 30, 20, 20])
    expect(ranks[1]).toBeCloseTo(0.5, 12)
    expect(ranks[0]).toBeCloseTo(-0.5, 12)
    expect(ranks[2]).toBeCloseTo(0, 12)
    expect(ranks[3]).toBeCloseTo(0, 12)
  })

  it('computes zero-sum NES utilities ordered descending', () => {
    const u = nesUtilities([1, 5, 3, 2])
    let sum = 0
    for (const v of u) sum += v
    expect(sum).toBeCloseTo(0, 12)
    expect(u[1]).toBeGreaterThan(u[2] ?? 0)
    expect(u[2]).toBeGreaterThan(u[3] ?? 0)
    expect(u[3]).toBeGreaterThanOrEqual(u[0] ?? 0)
    expect(u[3]).toBeCloseTo(-0.25, 12)
    expect(u[0]).toBeCloseTo(-0.25, 12)
  })
})

describe.each(factories)('$name', ({ create, popSize }) => {
  const target = [1.5, -1.0, 0.75, 2.0, -0.5]

  it('is deterministic from a seeded RNG', () => {
    const a = create(target.length)
    const b = create(target.length)
    const rngA = makeRng(42)
    const rngB = makeRng(42)

    for (let step = 0; step < 5; step++) {
      const candA = a.ask(popSize, rngA)
      const candB = b.ask(popSize, rngB)
      expect(candA).toEqual(candB)
      a.tell(candA.map((w) => sphere(w, target)))
      b.tell(candB.map((w) => sphere(w, target)))
      expect(a.mean).toEqual(b.mean)
      expect(a.best).toEqual(b.best)
      expect(a.bestFitness).toBe(b.bestFitness)
    }
  })

  it('converges on a quadratic objective', () => {
    const opt = create(target.length)
    const rng = makeRng(123)
    const initialDist = Math.abs(sphere(opt.mean, target))

    for (let step = 0; step < 80; step++) {
      const candidates = opt.ask(popSize, rng)
      opt.tell(candidates.map((w) => sphere(w, target)))
    }

    const finalDist = Math.abs(sphere(opt.mean, target))
    expect(opt.step).toBe(80)
    expect(finalDist).toBeLessThan(initialDist * 0.05)
    expect(Math.abs(opt.bestFitness)).toBeLessThan(initialDist * 0.05)
  })

  it('converges on a noisy quadratic objective', () => {
    const opt = create(target.length)
    const rng = makeRng(777)
    const noiseRng = makeRng(999)
    const initialDist = Math.abs(sphere(opt.mean, target))

    for (let step = 0; step < 100; step++) {
      const candidates = opt.ask(popSize, rng)
      opt.tell(
        candidates.map((w) => sphere(w, target) + noiseRng.genGaussian() * 0.25)
      )
    }

    const finalDist = Math.abs(sphere(opt.mean, target))
    expect(finalDist).toBeLessThan(initialDist * 0.15)
  })

  it('round-trips checkpoint state via JSON identically', () => {
    const opt = create(target.length)
    const rng = makeRng(314)

    for (let step = 0; step < 10; step++) {
      const candidates = opt.ask(popSize, rng)
      opt.tell(candidates.map((w) => sphere(w, target)))
    }

    const serialized = JSON.stringify(opt.toState())
    const restored = fromState(JSON.parse(serialized))

    expect(restored.step).toBe(opt.step)
    expect(restored.bestFitness).toBe(opt.bestFitness)
    expect(restored.mean).toEqual(opt.mean)
    expect(restored.best).toEqual(opt.best)

    const nextRngA = makeRng(2718)
    const nextRngB = makeRng(2718)
    const nextA = opt.ask(popSize, nextRngA)
    const nextB = restored.ask(popSize, nextRngB)
    expect(nextB).toEqual(nextA)

    const fitA = nextA.map((w) => sphere(w, target))
    const fitB = nextB.map((w) => sphere(w, target))
    opt.tell(fitA)
    restored.tell(fitB)
    expect(restored.mean).toEqual(opt.mean)
    expect(restored.bestFitness).toBe(opt.bestFitness)
  })
})

describe('mirror-pair symmetry', () => {
  it.each([
    [
      'AntitheticES',
      () => new AntitheticES({ dim: 6, initialMean: [1, -2, 3, 0, 0.5, -0.5] }),
    ],
    ['PGPE', () => new PGPE({ dim: 6, initialMean: [1, -2, 3, 0, 0.5, -0.5] })],
  ])('%s produces symmetric pairs around mean', (_name, factory) => {
    const opt = factory()
    const candidates = opt.ask(12, makeRng(55))
    for (let k = 0; k < 6; k++) {
      const pos = candidates[2 * k]
      const neg = candidates[2 * k + 1]
      expect(pos).toBeDefined()
      expect(neg).toBeDefined()
      for (let i = 0; i < opt.mean.length; i++) {
        const midpoint = 0.5 * ((pos?.[i] ?? 0) + (neg?.[i] ?? 0))
        expect(midpoint).toBeCloseTo(opt.mean[i] ?? 0, 12)
      }
    }
  })

  it('rejects odd candidate counts for AntitheticES and PGPE', () => {
    const aes = new AntitheticES({ dim: 3 })
    const pgpe = new PGPE({ dim: 3 })
    expect(() => aes.ask(5, makeRng(1))).toThrow(/even/)
    expect(() => pgpe.ask(5, makeRng(1))).toThrow(/even/)
  })
})

describe('CMAES mode selection', () => {
  it('uses full covariance for dim <= 250 and separable fallback for dim > 250', () => {
    const full = new CMAES({ dim: 10 })
    const boundary = new CMAES({ dim: 250 })
    const large = new CMAES({ dim: 251 })
    const forced = new CMAES({ dim: 10, separable: true })

    expect(full.mode).toBe('full')
    expect(boundary.mode).toBe('full')
    expect(large.mode).toBe('separable')
    expect(forced.mode).toBe('separable')
  })

  it('converges in separable mode', () => {
    const target = [1, -1, 0.5, 2, -1.5, 0.25]
    const opt = new CMAES({
      dim: target.length,
      separable: true,
      initialSigma: 0.6,
    })
    const rng = makeRng(2025)
    const initialDist = Math.abs(sphere(opt.mean, target))

    for (let step = 0; step < 80; step++) {
      const candidates = opt.ask(16, rng)
      opt.tell(candidates.map((w) => sphere(w, target)))
    }

    expect(Math.abs(sphere(opt.mean, target))).toBeLessThan(initialDist * 0.05)
  })
})
