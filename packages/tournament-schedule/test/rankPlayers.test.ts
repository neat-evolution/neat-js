import { describe, expect, test } from 'vite-plus/test'

import { rankPlayers } from '../src/rankPlayers.ts'

const mean = (values: readonly number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

describe('rankPlayers', () => {
  test('handles empty matrices and single players cleanly', () => {
    expect(rankPlayers([])).toEqual([])
    expect(rankPlayers([[]])).toEqual([])
    expect(rankPlayers([], { mode: 'pairwise' })).toEqual([])
    expect(rankPlayers([[1], [0]])).toEqual([1500])
    expect(rankPlayers([[0]], { mode: 'pairwise', anchor: 1200 })).toEqual([
      1200,
    ])
  })

  test('gives equal anchored ratings when all players tie', () => {
    const tiedMatches = [
      [1, 1, 1],
      [0.5, 0.5, 0.5],
      [0, 0, 0],
    ]
    const ratings = rankPlayers(tiedMatches)
    expect(ratings).toHaveLength(3)
    for (const r of ratings) expect(r).toBeCloseTo(1500, 6)

    // Symmetric rock-paper-scissors cycle in pairwise mode
    const rps = [
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 0],
    ]
    const rpsRatings = rankPlayers(rps, { mode: 'pairwise' })
    for (const r of rpsRatings) expect(r).toBeCloseTo(1500, 6)
  })

  test('preserves monotonicity and transitivity in match results', () => {
    // Player 0 > Player 1 > Player 2 > Player 3
    const results = [
      [1, 0.8, 0.5, 0],
      [1, 0.9, 0.4, 0.1],
      [0.9, 0.7, 0.6, 0.2],
      [1, 0.6, 0.5, 0],
      [0.8, 0.9, 0.4, 0.2],
    ]
    const ratings = rankPlayers(results)
    expect(mean(ratings)).toBeCloseTo(1500, 6)
    expect(ratings[0]).toBeGreaterThan(ratings[1] ?? 0)
    expect(ratings[1]).toBeGreaterThan(ratings[2] ?? 0)
    expect(ratings[2]).toBeGreaterThan(ratings[3] ?? 0)
  })

  test('preserves transitivity across sparse pairwise chains', () => {
    // 0 beat 1 (75%), 1 beat 2 (75%), 0 and 2 never played directly
    const pairwise = [
      [0, 0.75, 0],
      [0.25, 0, 0.75],
      [0, 0.25, 0],
    ]
    const ratings = rankPlayers(pairwise, { mode: 'pairwise' })
    expect(mean(ratings)).toBeCloseTo(1500, 6)
    expect(ratings[0]).toBeGreaterThan(ratings[1] ?? 0)
    expect(ratings[1]).toBeGreaterThan(ratings[2] ?? 0)
    // Gap between 0 and 2 should be roughly twice the gap between 0 and 1
    const gap01 = (ratings[0] ?? 0) - (ratings[1] ?? 0)
    const gap12 = (ratings[1] ?? 0) - (ratings[2] ?? 0)
    expect(gap01).toBeCloseTo(gap12, 1)
    // 3:1 odds is ~190.85 Elo points
    expect(gap01).toBeGreaterThan(180)
    expect(gap01).toBeLessThan(200)
  })

  test('is scale-invariant for duplicated matches and scaled pairwise counts', () => {
    const base = [
      [1, 0.5, 0],
      [0.5, 1, 0],
      [1, 0, 0.5],
      [1, 0.8, 0.2],
    ]
    const doubled = [...base, ...base]
    const r1 = rankPlayers(base)
    const r2 = rankPlayers(doubled)
    for (let i = 0; i < r1.length; i++) {
      expect(r2[i]).toBeCloseTo(r1[i] ?? 0, 6)
    }

    const pairwise = [
      [0, 7, 9],
      [3, 0, 6],
      [1, 4, 0],
    ]
    const scaled = pairwise.map((row) => row.map((v) => v * 17))
    const p1 = rankPlayers(pairwise, { mode: 'pairwise' })
    const p2 = rankPlayers(scaled, { mode: 'pairwise' })
    for (let i = 0; i < p1.length; i++) {
      expect(p2[i]).toBeCloseTo(p1[i] ?? 0, 6)
    }
  })

  test('stays finite and well-ordered on extreme 100% wins and 0% losses', () => {
    const extreme = [
      [1, 0.5, 0],
      [1, 0.5, 0],
      [1, 0.5, 0],
    ]
    const ratings = rankPlayers(extreme)
    expect(ratings.every(Number.isFinite)).toBe(true)
    expect(mean(ratings)).toBeCloseTo(1500, 6)
    expect(ratings[0]).toBeGreaterThan(1700)
    expect(ratings[1]).toBeCloseTo(1500, 3)
    expect(ratings[2]).toBeLessThan(1300)
  })
})
