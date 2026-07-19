import { describe, expect, test } from 'vitest'
import {
  categoricalCrossEntropy,
  kullbackLeiblerDivergence,
  meanAbsoluteError,
  meanSquaredError,
} from '../src/loss/index.js'
import {
  binaryAccuracy,
  categoricalAccuracy,
  explainedVariance,
  meanAbsolutePercentageError,
  rootMeanSquaredError,
  sparseCategoricalAccuracy,
  sparseTopKCategoricalAccuracy,
  topKCategoricalAccuracy,
} from '../src/metric/index.js'

describe('stateless metrics', () => {
  test('pins regression reference values', () => {
    const predicted = new Float64Array([2, 4, 8])
    const expected = new Float64Array([1, 5, 5])

    expect(meanSquaredError(predicted, expected)).toBeCloseTo(11 / 3, 14)
    expect(rootMeanSquaredError(predicted, expected)).toBeCloseTo(
      Math.sqrt(11 / 3),
      13
    )
    expect(meanAbsoluteError(predicted, expected)).toBeCloseTo(5 / 3, 14)
    expect(meanAbsolutePercentageError(predicted, expected)).toBeCloseTo(60, 13)
    expect(explainedVariance(predicted, expected)).toBeCloseTo(0.25, 14)
  })

  test('pins binary, categorical, and deterministic top-k values', () => {
    expect(binaryAccuracy([0.9, 0.2, 0.49, 0.5], [1, 0, 1, 1])).toBe(0.75)
    expect(categoricalAccuracy([0.1, 0.7, 0.2], [0, 1, 0])).toBe(1)
    expect(sparseCategoricalAccuracy([0.1, 0.7, 0.2], 2)).toBe(0)
    expect(topKCategoricalAccuracy([0.1, 0.3, 0.6], [0, 1, 0], 2)).toBe(1)
    expect(sparseTopKCategoricalAccuracy([0.5, 0.5, 0], 1, 1)).toBe(0)
    expect(sparseTopKCategoricalAccuracy([0.5, 0.5, 0], 1, 2)).toBe(1)
  })

  test('uses the same clipped probability semantics as value-only losses', () => {
    expect(categoricalCrossEntropy([0.8, 0.2], [1, 0])).toBeCloseTo(
      -Math.log(0.8),
      14
    )
    expect(kullbackLeiblerDivergence([0.5, 0.5], [0.25, 0.75])).toBeCloseTo(
      0.25 * Math.log(0.5) + 0.75 * Math.log(1.5),
      14
    )
  })

  test('declares empty, shape, and nonfinite behavior', () => {
    expect(meanSquaredError([], [])).toBe(0)
    expect(explainedVariance([], [])).toBe(0)
    expect(binaryAccuracy([], [])).toBe(0)
    expect(() => categoricalAccuracy([], [])).toThrow(/requires a category/)
    expect(() => explainedVariance([1], [1, 2])).toThrow(/aligned/)
    expect(() => binaryAccuracy([Number.NaN], [0])).toThrow(/finite/)
    expect(() => sparseTopKCategoricalAccuracy([1], 0, 0)).toThrow(/positive/)
  })

  test('does not mutate inputs or retain state between calls', () => {
    const predicted = new Float64Array([0.2, 0.8])
    const expected = new Float64Array([0, 1])
    const predictedBefore = predicted.slice()
    const expectedBefore = expected.slice()

    const first = kullbackLeiblerDivergence(predicted, expected)
    kullbackLeiblerDivergence([0.9, 0.1], [1, 0])
    const second = kullbackLeiblerDivergence(predicted, expected)

    expect(second).toBe(first)
    expect(predicted).toEqual(predictedBefore)
    expect(expected).toEqual(expectedBefore)
  })
})
