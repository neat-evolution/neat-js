import { Activation } from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'

import { toActivationDerivative, toActivationFunction } from '../src/index.js'

describe('Rust-compatible CPPN activations', () => {
  test.each([
    -1, -0.4, 0, 0.25, 0.8,
  ])('evaluates Gaussian and OffsetGaussian at x=%f', (x) => {
    const scaled = 2.5 * x
    const gaussian = Math.exp(-(scaled * scaled))

    expect(toActivationFunction(Activation.Gaussian)(x)).toBeCloseTo(
      gaussian,
      15
    )
    expect(toActivationFunction(Activation.OffsetGaussian)(x)).toBeCloseTo(
      2 * gaussian - 1,
      15
    )
  })

  test.each([
    Activation.Gaussian,
    Activation.OffsetGaussian,
  ])('%s derivative agrees with central finite differences', (activation) => {
    const x = 0.37
    const epsilon = 1e-6
    const fn = toActivationFunction(activation)
    const numerical = (fn(x + epsilon) - fn(x - epsilon)) / (2 * epsilon)
    const analytic = toActivationDerivative(activation)(x, fn(x))

    expect(analytic).toBeCloseTo(numerical, 8)
  })

  test('keeps Linear unbounded and uses HardTanh for the legacy clamp', () => {
    expect(toActivationFunction(Activation.Linear)(2)).toBe(2)
    expect(toActivationFunction(Activation.HardTanh)(2)).toBe(1)
  })
})
