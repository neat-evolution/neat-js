import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  computeNovelty,
  createHallOfFamePolicy,
  createNoveltyPolicy,
  createPhasedSearchPolicy,
  euclideanDistance,
} from '../src/index.ts'

describe('createPhasedSearchPolicy', () => {
  test('switches from complexify to simplify and back after plateau', () => {
    const rates = {
      addLinkProbability: 0.15,
      addNodeProbability: 0.03,
      removeLinkProbability: 0.01,
      removeNodeProbability: 0.005,
    }
    const policy = createPhasedSearchPolicy({
      complexityThreshold: 5,
      plateauGenerations: 3,
      simplifyPruningRates: {
        removeLinkProbability: 0.2,
        removeNodeProbability: 0.05,
      },
    })

    expect(policy.name).toBe('phased-search')
    expect(policy.getPhase()).toBe('complexify')

    // First generation establishes baseline = 10.
    policy.onGeneration({ generation: 0, meanLinks: 10, mutationRates: rates })
    expect(policy.getBaseline()).toBe(10)
    expect(policy.getPhase()).toBe('complexify')

    // Crossing baseline + threshold triggers simplify and zeroes add probabilities.
    policy.onGeneration({ generation: 1, meanLinks: 16, mutationRates: rates })
    expect(policy.getPhase()).toBe('simplify')
    expect(rates.addLinkProbability).toBe(0)
    expect(rates.addNodeProbability).toBe(0)
    expect(rates.removeLinkProbability).toBe(0.2)
    expect(rates.removeNodeProbability).toBe(0.05)

    // Dropping links resets plateau count.
    policy.onGeneration({ generation: 2, meanLinks: 14, mutationRates: rates })
    expect(policy.getPlateauCount()).toBe(0)
    expect(policy.getPhase()).toBe('simplify')

    // Three plateau generations return to complexify, update baseline, and restore rates.
    policy.onGeneration({ generation: 3, meanLinks: 14, mutationRates: rates })
    policy.onGeneration({ generation: 4, meanLinks: 14, mutationRates: rates })
    expect(policy.getPhase()).toBe('simplify')
    policy.onGeneration({
      generation: 5,
      meanLinks: 14.5,
      mutationRates: rates,
    })
    expect(policy.getPhase()).toBe('complexify')
    expect(policy.getBaseline()).toBe(14.5)
    expect(rates.addLinkProbability).toBe(0.15)
    expect(rates.addNodeProbability).toBe(0.03)
    expect(rates.removeLinkProbability).toBe(0.01)
    expect(rates.removeNodeProbability).toBe(0.005)
  })
})

describe('createNoveltyPolicy', () => {
  test('computes k-NN Euclidean novelty and maintains a bounded archive', () => {
    expect(euclideanDistance([0, 0], [3, 4])).toBe(5)

    const neighbors = [
      [0, 0],
      [1, 0],
      [10, 0],
    ]
    expect(computeNovelty([0, 0], neighbors, [], 2)).toBe(0.5)

    const policy = createNoveltyPolicy({
      k: 2,
      archiveThreshold: 0.5,
      maxArchiveSize: 2,
      noveltyWeight: 0.5,
    })

    expect(policy.name).toBe('novelty')
    policy.record([0, 0])
    policy.record([1, 0])
    policy.record([5, 0])
    // Bounded to maxArchiveSize = 2 (oldest [0, 0] evicted).
    expect(policy.getArchiveSize()).toBe(2)
    expect(policy.getArchive()).toEqual([
      [1, 0],
      [5, 0],
    ])

    policy.clear()
    expect(policy.getArchiveSize()).toBe(0)
  })

  test('blends normalized novelty with fitness in evaluateGeneration', () => {
    const policy = createNoveltyPolicy({
      k: 2,
      archiveThreshold: 100, // keep archive empty for exact calculation
      noveltyWeight: 0.5,
    })

    const blended = policy.evaluateGeneration([
      { fitness: 10, behavior: [0, 0] },
      { fitness: 10, behavior: [0, 0] },
      { fitness: 10, behavior: [10, 0] },
    ])

    // [10, 0] is strictly more novel than the two clustered [0, 0] entries.
    expect(blended[2]).toBeGreaterThan(blended[0] as number)
    expect(blended[2]).toBeCloseTo(0.5 * 10 + 0.5 * 1, 6)
    expect(blended[0]).toBeCloseTo(0.5 * 10 + 0.5 * 0.5, 6)
  })
})

describe('createHallOfFamePolicy', () => {
  test('filters by snapshotEvery and minDistance, keeps rolling maxSize', () => {
    const hof = createHallOfFamePolicy<string>({
      snapshotEvery: 5,
      maxSize: 2,
      minDistance: 1,
    })

    expect(hof.name).toBe('hall-of-fame')
    expect(
      hof.snapshot({ generation: 1, fitness: 1, item: 'g1', behavior: [0, 0] })
    ).toBe(false)
    expect(
      hof.snapshot({ generation: 5, fitness: 2, item: 'g5', behavior: [0, 0] })
    ).toBe(true)
    // Too close to g5.
    expect(
      hof.snapshot({
        generation: 10,
        fitness: 3,
        item: 'g10',
        behavior: [0.2, 0.2],
      })
    ).toBe(false)
    expect(
      hof.snapshot({
        generation: 15,
        fitness: 4,
        item: 'g15',
        behavior: [2, 0],
      })
    ).toBe(true)
    // Rolling eviction drops g5 when g20 is added.
    expect(
      hof.snapshot({
        generation: 20,
        fitness: 5,
        item: 'g20',
        behavior: [5, 0],
      })
    ).toBe(true)

    expect(hof.getEntries().map((e) => e.item)).toEqual(['g15', 'g20'])
  })

  test('supports deterministic seeded sampling and JSON round-trip', () => {
    const hof = createHallOfFamePolicy<string>({
      snapshotEvery: 1,
      maxSize: 10,
    })
    for (let i = 0; i < 6; i++) {
      hof.snapshot({
        generation: i,
        fitness: i,
        item: `champ-${i}`,
        behavior: [i, 0],
      })
    }

    const s1 = hof.sample(3, createRNG('99')).map((e) => e.item)
    const s2 = hof.sample(3, createRNG('99')).map((e) => e.item)
    expect(s1).toEqual(s2)
    expect(new Set(s1).size).toBe(3)

    const json = JSON.parse(JSON.stringify(hof.toJSON()))
    const restored = createHallOfFamePolicy<string>({ maxSize: 10 })
    restored.fromJSON(json)
    expect(restored.getEntries()).toEqual(hof.getEntries())
  })
})
