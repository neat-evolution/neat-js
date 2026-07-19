import { describe, expect, it } from 'vitest'
import { groupBy } from '../../src/statistics/groupBy.js'
import { mean } from '../../src/statistics/mean.js'
import { median } from '../../src/statistics/median.js'
import { summary } from '../../src/statistics/summary.js'
import { standardDeviation, variance } from '../../src/statistics/variance.js'

describe('aggregation', () => {
  describe('groupBy', () => {
    it('groups values in input order', () => {
      const values = [
        { group: 'odd', value: 1 },
        { group: 'even', value: 2 },
        { group: 'odd', value: 3 },
      ] as const

      expect(groupBy(values, ({ group }) => group)).toEqual(
        new Map([
          ['odd', [values[0], values[2]]],
          ['even', [values[1]]],
        ])
      )
    })

    it('returns an empty map for an empty input', () => {
      expect(groupBy([], String)).toEqual(new Map())
    })
  })

  describe('mean', () => {
    it('computes arithmetic mean', () => {
      expect(mean([1, 2, 3, 4, 5])).toBe(3)
    })

    it('accepts typed arrays used by learner hot paths', () => {
      const values = new Float64Array([1, 2, 3])
      expect(mean(values)).toBe(2)
      expect(median(values)).toBe(2)
      expect(summary(values).median).toBe(2)
      expect(standardDeviation(values)).toBeCloseTo(Math.sqrt(2 / 3))
    })

    it('returns 0 for empty array', () => {
      expect(mean([])).toBe(0)
    })
  })

  describe('median', () => {
    it('returns middle value for odd-length array', () => {
      expect(median([1, 3, 5])).toBe(3)
    })

    it('returns average of two middle values for even-length array', () => {
      expect(median([1, 2, 3, 4])).toBe(2.5)
    })

    it('returns 0 for empty array', () => {
      expect(median([])).toBe(0)
    })

    it('does not mutate its input', () => {
      const values = [3, 1, 2]

      expect(median(values)).toBe(2)
      expect(values).toEqual([3, 1, 2])
    })
  })

  describe('variance', () => {
    it('computes population variance', () => {
      expect(variance([2, 4, 4, 4, 5, 5, 7, 9])).toBe(4)
    })

    it('returns 0 for empty array', () => {
      expect(variance([])).toBe(0)
    })
  })

  describe('standardDeviation', () => {
    it('computes population standard deviation', () => {
      expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2)
    })
  })

  describe('summary', () => {
    it('returns full summary', () => {
      const result = summary([1, 2, 3, 4, 5])

      expect(result.count).toBe(5)
      expect(result.min).toBe(1)
      expect(result.max).toBe(5)
      expect(result.mean).toBe(3)
      expect(result.median).toBe(3)
      expect(result.variance).toBe(2)
      expect(result.standardDeviation).toBeCloseTo(Math.sqrt(2))
    })

    it('returns zeros for empty array', () => {
      const result = summary([])
      expect(result.count).toBe(0)
      expect(result.mean).toBe(0)
      expect(result).toEqual({
        count: 0,
        min: 0,
        max: 0,
        mean: 0,
        median: 0,
        variance: 0,
        standardDeviation: 0,
      })
    })

    it('rejects nonfinite descriptive inputs consistently', () => {
      expect(() => mean([Number.NaN])).toThrow(/finite/)
      expect(() => median([Number.POSITIVE_INFINITY])).toThrow(/finite/)
      expect(() => variance([Number.NEGATIVE_INFINITY])).toThrow(/finite/)
      expect(() => summary([1, Number.NaN])).toThrow(/finite/)
    })
  })
})
