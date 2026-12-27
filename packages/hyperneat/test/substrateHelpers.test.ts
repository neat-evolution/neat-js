import { describe, expect, it } from 'vite-plus/test'

import { grid, point, POINT_SCALE, ring } from '../src/index.ts'

describe('substrate helpers', () => {
  it('snaps point coordinates to POINT_SCALE', () => {
    const p = point(0.3, -0.7)
    expect(p[0] * POINT_SCALE).toBe(Math.floor(p[0] * POINT_SCALE))
    expect(p[1] * POINT_SCALE).toBe(Math.floor(p[1] * POINT_SCALE))
    expect(point(0, 1)).toEqual([0, 1])
    expect(point(-1, 0)).toEqual([-1, 0])
  })

  it('builds a row-major grid in [-1, 1] and centers singleton axes', () => {
    const g = grid(3, 2)
    expect(g).toHaveLength(6)
    expect(g[0]).toEqual([-1, -1])
    expect(g[1]).toEqual([0, -1])
    expect(g[2]).toEqual([1, -1])
    expect(g[3]).toEqual([-1, 1])
    expect(g[4]).toEqual([0, 1])
    expect(g[5]).toEqual([1, 1])

    expect(grid(1, 1)).toEqual([[0, 0]])
    expect(grid(2, 1, { yRange: [-0.5, -0.5] })).toEqual([
      [-1, -0.5],
      [1, -0.5],
    ])
  })

  it('builds evenly spaced rings centered at (0, y)', () => {
    const unit = ring(4, 0)
    expect(unit).toHaveLength(4)
    expect(unit[0]?.[0]).toBeCloseTo(0, 5)
    expect(unit[0]?.[1]).toBeCloseTo(-1, 5)
    expect(unit[1]?.[0]).toBeCloseTo(1, 5)
    expect(unit[1]?.[1]).toBeCloseTo(0, 5)

    const shifted = ring(4, 0.5)
    for (const [x, y] of shifted) {
      expect(x).toBeGreaterThanOrEqual(-1)
      expect(x).toBeLessThanOrEqual(1)
      expect(y).toBeGreaterThanOrEqual(-1)
      expect(y).toBeLessThanOrEqual(1)
    }

    const custom = ring(6, 0, { radius: 0.4 })
    for (const [x, y] of custom) {
      expect(Math.hypot(x, y)).toBeCloseTo(0.4, 5)
    }
  })

  it('rejects non-positive integer dimensions', () => {
    expect(() => grid(0, 2)).toThrow(/positive integer/)
    expect(() => grid(2, -1)).toThrow(/positive integer/)
    expect(() => ring(0)).toThrow(/positive integer/)
  })
})
