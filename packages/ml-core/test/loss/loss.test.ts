import { describe, expect, test } from 'vitest'

import {
  binaryCrossEntropy,
  binaryCrossEntropyWithGradient,
  categoricalCrossEntropyWithGradient,
  huber,
  huberWithGradient,
  kullbackLeiblerDivergence,
  kullbackLeiblerDivergenceWithGradient,
  meanAbsoluteErrorWithGradient,
  meanSquaredError,
  meanSquaredErrorInto,
  meanSquaredErrorWithGradient,
  sparseCategoricalCrossEntropy,
  sparseCategoricalCrossEntropyWithGradient,
} from '../../src/loss/index.js'

describe('regression losses', () => {
  test('computes MSE into caller-owned typed storage', () => {
    const predicted = new Float64Array([1, 3])
    const expected = [0, 1] as const
    const gradient = new Float64Array(2)

    expect(meanSquaredErrorInto(predicted, expected, gradient)).toBe(2.5)
    expect([...gradient]).toEqual([1, 2])
    expect(meanSquaredErrorWithGradient(predicted, expected)).toEqual({
      value: 2.5,
      gradient,
    })
  })

  test('defines empty, shape, and finite-input behavior', () => {
    expect(meanSquaredError([], [])).toBe(0)
    expect(() => meanSquaredError([1], [])).toThrow(/aligned vectors/)
    expect(() => meanSquaredError([Number.NaN], [0])).toThrow(/must be finite/)
    expect(() => meanSquaredErrorInto([1], [0], new Float64Array(2))).toThrow(
      /expected 1 gradients/
    )
  })

  test('computes MAE with a zero subgradient at equality', () => {
    const result = meanAbsoluteErrorWithGradient([1, 3, 2], [1, 1, 4])

    expect(result.value).toBeCloseTo(4 / 3, 14)
    expect([...result.gradient]).toEqual([0, 1 / 3, -1 / 3])
  })

  test('computes quadratic and linear Huber branches', () => {
    const result = huberWithGradient([0.5, 3], [0, 0], 1)

    expect(result.value).toBe((0.5 * 0.5 ** 2 + 2.5) / 2)
    expect([...result.gradient]).toEqual([0.25, 0.5])
    expect(() => huberWithGradient([1], [0], 0)).toThrow(/finite and positive/)
  })
})

describe('classification losses', () => {
  test('value-only APIs agree with gradient-producing forms', () => {
    expect(binaryCrossEntropy([0.8], [1])).toBe(
      binaryCrossEntropyWithGradient([0.8], [1]).value
    )
    expect(sparseCategoricalCrossEntropy([0.25, 0.75], 1)).toBe(
      sparseCategoricalCrossEntropyWithGradient([0.25, 0.75], 1).value
    )
    expect(kullbackLeiblerDivergence([0.5, 0.5], [0.75, 0.25])).toBe(
      kullbackLeiblerDivergenceWithGradient([0.5, 0.5], [0.75, 0.25]).value
    )
    expect(huber([0.5], [0], 1)).toBe(huberWithGradient([0.5], [0], 1).value)
  })

  test('computes mean binary cross-entropy from probabilities', () => {
    const probabilities = binaryCrossEntropyWithGradient([0.8, 0.25], [1, 0])

    expect(probabilities.value).toBeCloseTo(
      (-Math.log(0.8) - Math.log(0.75)) / 2,
      14
    )
  })

  test('computes categorical probability loss and its adjoint', () => {
    const result = categoricalCrossEntropyWithGradient(
      [0.2, 0.3, 0.5],
      [0, 1, 0]
    )

    expect(result.value).toBeCloseTo(-Math.log(0.3), 14)
    expect([...result.gradient]).toEqual([0, expect.closeTo(-1 / 0.3, 14), 0])
  })

  test('sparse forms agree with one-hot forms', () => {
    expect(
      sparseCategoricalCrossEntropyWithGradient([0.2, 0.3, 0.5], 1)
    ).toEqual(categoricalCrossEntropyWithGradient([0.2, 0.3, 0.5], [0, 1, 0]))
  })

  test('computes KL(expected || predicted) and its prediction gradient', () => {
    const result = kullbackLeiblerDivergenceWithGradient(
      [0.5, 0.5],
      [0.75, 0.25]
    )

    expect(result.value).toBeCloseTo(
      0.75 * Math.log(1.5) + 0.25 * Math.log(0.5),
      14
    )
    expect([...result.gradient]).toEqual([-1.5, -0.5])
  })

  test('rejects invalid probability, target, epsilon, and category inputs', () => {
    expect(() => binaryCrossEntropyWithGradient([1.1], [1])).toThrow(
      /between 0 and 1/
    )
    expect(() =>
      categoricalCrossEntropyWithGradient([0.5, 0.5], [1, 1])
    ).toThrow(/sum to 1/)
    expect(() =>
      binaryCrossEntropyWithGradient([0.5], [1], { epsilon: 0 })
    ).toThrow(/epsilon/)
    expect(() =>
      sparseCategoricalCrossEntropyWithGradient([0.5, 0.5], 2)
    ).toThrow(/outside/)
  })
})

describe('loss derivatives', () => {
  test.each([
    [
      'mean squared error',
      [0.25, -0.75],
      (values: number[]) => meanSquaredErrorWithGradient(values, [0.5, 0.25]),
    ],
    [
      'mean absolute error',
      [0.25, -0.75],
      (values: number[]) => meanAbsoluteErrorWithGradient(values, [0.5, 0.25]),
    ],
    [
      'Huber',
      [0.25, -1.75],
      (values: number[]) => huberWithGradient(values, [0.5, 0.25], 1),
    ],
    [
      'binary probability cross-entropy',
      [0.25, 0.75],
      (values: number[]) => binaryCrossEntropyWithGradient(values, [1, 0]),
    ],
    [
      'categorical probability cross-entropy',
      [0.2, 0.3, 0.5],
      (values: number[]) =>
        categoricalCrossEntropyWithGradient(values, [0, 1, 0]),
    ],
    [
      'KL divergence',
      [0.4, 0.6],
      (values: number[]) =>
        kullbackLeiblerDivergenceWithGradient(values, [0.75, 0.25]),
    ],
  ] as const)('%s matches central finite differences', (_label, input, fn) => {
    const values: number[] = [...input]
    const analytic = fn(values).gradient
    const epsilon = 1e-6

    for (let index = 0; index < values.length; index++) {
      const plus = [...values]
      const minus = [...values]
      plus[index] = (plus[index] as number) + epsilon
      minus[index] = (minus[index] as number) - epsilon
      const numerical = (fn(plus).value - fn(minus).value) / (2 * epsilon)
      expect(analytic[index]).toBeCloseTo(numerical, 7)
    }
  })
})
