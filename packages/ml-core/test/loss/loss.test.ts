import { describe, expect, test } from 'vite-plus/test'

import {
  categoricalCrossEntropy,
  meanSquaredError,
} from '../../src/loss/index.ts'

describe('meanSquaredError', () => {
  test('averages squared differences over typed and plain vectors', () => {
    expect(meanSquaredError(new Float64Array([1, 3]), [0, 1])).toBe(2.5)
  })

  test('defines empty, shape, and finite-input behavior', () => {
    expect(meanSquaredError([], [])).toBe(0)
    expect(() => meanSquaredError([1], [])).toThrow(/aligned vectors/)
    expect(() => meanSquaredError([Number.NaN], [0])).toThrow(/must be finite/)
  })
})

describe('categoricalCrossEntropy', () => {
  test('scores the probability of the expected category', () => {
    expect(categoricalCrossEntropy([0.2, 0.3, 0.5], [0, 1, 0])).toBeCloseTo(
      -Math.log(0.3),
      14
    )
  })

  test('clips probabilities at epsilon', () => {
    expect(categoricalCrossEntropy([0, 1], [1, 0])).toBeCloseTo(
      -Math.log(1e-7),
      12
    )
    expect(
      categoricalCrossEntropy([0, 1], [1, 0], { epsilon: 0.1 })
    ).toBeCloseTo(-Math.log(0.1), 14)
  })

  test('rejects invalid probability, target, shape, and epsilon inputs', () => {
    expect(() => categoricalCrossEntropy([1.1, 0], [1, 0])).toThrow(
      /between 0 and 1/
    )
    expect(() => categoricalCrossEntropy([0.5, 0.5], [1, 1])).toThrow(
      /sum to 1/
    )
    expect(
      categoricalCrossEntropy([0.5, 0.5], [1, 1], {
        requireNormalizedTargets: false,
      })
    ).toBeCloseTo(2 * Math.log(2), 14)
    expect(() => categoricalCrossEntropy([], [])).toThrow(/non-empty/)
    expect(() =>
      categoricalCrossEntropy([0.5, 0.5], [1, 0], { epsilon: 0 })
    ).toThrow(/epsilon/)
  })
})
