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

  test.each([
    [Activation.None, 0.37],
    [Activation.Linear, -0.42],
    [Activation.ReLU, 0.37],
    [Activation.ReLU, -0.42],
    [Activation.LeakyReLU, 0.37],
    [Activation.LeakyReLU, -0.42],
    [Activation.ELU, 0.37],
    [Activation.ELU, -0.42],
    [Activation.Sigmoid, 0.37],
    [Activation.Swish, -0.42],
    [Activation.HardSigmoid, 0.37],
    [Activation.HardSigmoid, 3],
    [Activation.Tanh, 0.37],
    [Activation.HardTanh, 0.37],
    [Activation.HardTanh, 1.5],
    [Activation.Gaussian, 0.37],
    [Activation.OffsetGaussian, 0.37],
    [Activation.GELU, 0.37],
    [Activation.Sine, 0.37],
    [Activation.Cos, 0.37],
    [Activation.Square, 0.37],
    [Activation.Abs, -0.42],
    [Activation.Softsign, -0.42],
    [Activation.Exp, 0.37],
    [Activation.ClippedExp, 0.37],
    [Activation.ClippedExp, 1.5],
    [Activation.Softplus, -0.42],
    [Activation.Mish, 0.37],
  ] as const)('%s derivative matches finite differences at %f', (activation, x) => {
    const epsilon = 1e-6
    const fn = toActivationFunction(activation)
    const numerical = (fn(x + epsilon) - fn(x - epsilon)) / (2 * epsilon)
    const analytic = toActivationDerivative(activation)(x, fn(x))

    expect(analytic).toBeCloseTo(numerical, 6)
  })

  test('defines Step and Abs derivative boundaries explicitly', () => {
    const stepDerivative = toActivationDerivative(Activation.Step)
    const absoluteDerivative = toActivationDerivative(Activation.Abs)

    expect(stepDerivative(-0.37, 0)).toBe(0)
    expect(stepDerivative(0.37, 1)).toBe(0)
    expect(() => stepDerivative(0, 0)).toThrow(/Step/)
    expect(absoluteDerivative(0, 0)).toBe(0)
  })
})
