import { describe, expect, test } from 'vitest'

import { supervisedLoss, supervisedLossInto } from '../src/index.js'

describe('supervisedLoss', () => {
  test('computes categorical cross-entropy and its probability adjoint', () => {
    const result = supervisedLoss(
      { kind: 'categorical-cross-entropy' },
      new Float64Array([0.2, 0.3, 0.5]),
      [0, 1, 0]
    )

    expect(result.loss).toBeCloseTo(-Math.log(0.3), 14)
    expect([...result.outputGradients]).toEqual([
      0,
      expect.closeTo(-1 / 0.3, 14),
      0,
    ])
  })

  test('matches categorical cross-entropy finite differences', () => {
    const outputs = [0.2, 0.3, 0.5]
    const target = [0, 1, 0]
    const epsilon = 1e-6
    const analytic = supervisedLoss(
      { kind: 'categorical-cross-entropy' },
      Float64Array.from(outputs),
      target
    ).outputGradients

    for (let index = 0; index < outputs.length; index++) {
      const plus = [...outputs]
      const minus = [...outputs]
      plus[index] = (plus[index] as number) + epsilon
      minus[index] = (minus[index] as number) - epsilon
      const plusLoss = supervisedLoss(
        { kind: 'categorical-cross-entropy' },
        Float64Array.from(plus),
        target
      ).loss
      const minusLoss = supervisedLoss(
        { kind: 'categorical-cross-entropy' },
        Float64Array.from(minus),
        target
      ).loss
      expect(analytic[index]).toBeCloseTo(
        (plusLoss - minusLoss) / (2 * epsilon),
        6
      )
    }
  })

  test('computes mean squared error with the matching reduction', () => {
    const result = supervisedLoss(
      { kind: 'mean-squared-error' },
      new Float64Array([1, 3]),
      [0, 1]
    )

    expect(result.loss).toBe(2.5)
    expect([...result.outputGradients]).toEqual([1, 2])
  })

  test('writes gradients into caller-owned reusable storage', () => {
    const outputGradients = new Float64Array(2)
    const loss = supervisedLossInto(
      { kind: 'mean-squared-error' },
      new Float64Array([1, 3]),
      [0, 1],
      outputGradients
    )

    expect(loss).toBe(2.5)
    expect([...outputGradients]).toEqual([1, 2])
    expect(() =>
      supervisedLossInto(
        { kind: 'mean-squared-error' },
        new Float64Array([1, 3]),
        [0, 1],
        new Float64Array(1)
      )
    ).toThrow(/expected 2 output gradients/)
  })

  test('matches mean-squared-error finite differences', () => {
    const outputs = new Float64Array([0.25, -0.75])
    const targets = [0.5, 0.25]
    const epsilon = 1e-6
    const analytic = supervisedLoss(
      { kind: 'mean-squared-error' },
      outputs,
      targets
    ).outputGradients

    for (let index = 0; index < outputs.length; index++) {
      const plus = outputs.slice()
      const minus = outputs.slice()
      plus[index] = (plus[index] as number) + epsilon
      minus[index] = (minus[index] as number) - epsilon
      const plusLoss = supervisedLoss(
        { kind: 'mean-squared-error' },
        plus,
        targets
      ).loss
      const minusLoss = supervisedLoss(
        { kind: 'mean-squared-error' },
        minus,
        targets
      ).loss
      expect(analytic[index]).toBeCloseTo(
        (plusLoss - minusLoss) / (2 * epsilon),
        8
      )
    }
  })

  test('keeps the probability adjoint finite near zero', () => {
    const result = supervisedLoss(
      { kind: 'categorical-cross-entropy', epsilon: 1e-7 },
      new Float64Array([1e-300, 1]),
      [1, 0]
    )

    expect(result.loss).toBeCloseTo(-Math.log(1e-7), 12)
    expect(result.outputGradients[0]).toBe(-1e7)
    expect(Number.isFinite(result.outputGradients[0])).toBe(true)
  })

  test('rejects malformed categorical targets', () => {
    expect(() =>
      supervisedLoss(
        { kind: 'categorical-cross-entropy' },
        new Float64Array([0.5, 0.5]),
        [1, 1]
      )
    ).toThrow(/sum to 1/)
  })

  test('rejects mismatched shapes and invalid probabilities', () => {
    expect(() =>
      supervisedLoss(
        { kind: 'categorical-cross-entropy' },
        new Float64Array([1]),
        [1, 0]
      )
    ).toThrow(/matching non-empty/)
    expect(() =>
      supervisedLoss(
        { kind: 'categorical-cross-entropy' },
        new Float64Array([-0.1, 1.1]),
        [1, 0]
      )
    ).toThrow(/between 0 and 1/)
  })
})
