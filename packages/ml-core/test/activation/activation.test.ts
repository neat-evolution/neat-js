import { describe, expect, test } from 'vitest'

import {
  absoluteDerivative,
  clippedExponential,
  clippedExponentialDerivative,
  cosine2x,
  cosine2xDerivative,
  elu,
  eluDerivative,
  exponential,
  exponentialDerivative,
  gaussian,
  gaussianDerivative,
  gelu,
  geluDerivative,
  hardSigmoid,
  hardSigmoidDerivative,
  hardTanh,
  hardTanhDerivative,
  identity,
  identityDerivative,
  leakyRelu,
  leakyReluDerivative,
  logSoftmax,
  mish,
  mishDerivative,
  offsetGaussian,
  offsetGaussianDerivative,
  relu,
  reluDerivative,
  sigmoid,
  sigmoidDerivative,
  silu,
  siluDerivative,
  sine2x,
  sine2xDerivative,
  softmax,
  softmaxInto,
  softmaxJacobianVectorProductInto,
  softplus,
  softplusDerivative,
  softsign,
  softsignDerivative,
  square,
  squareDerivative,
  stepDerivative,
  tanh,
  tanhDerivative,
} from '../../src/activation/index.js'

describe('scalar activations', () => {
  test.each([
    [identity, identityDerivative, 0.37],
    [relu, reluDerivative, 0.37],
    [relu, reluDerivative, -0.42],
    [leakyRelu, leakyReluDerivative, -0.42],
    [elu, eluDerivative, -0.42],
    [sigmoid, sigmoidDerivative, -0.42],
    [silu, siluDerivative, -0.42],
    [hardSigmoid, hardSigmoidDerivative, 0.37],
    [tanh, tanhDerivative, 0.37],
    [hardTanh, hardTanhDerivative, 0.37],
    [gaussian, gaussianDerivative, 0.37],
    [offsetGaussian, offsetGaussianDerivative, 0.37],
    [gelu, geluDerivative, 0.37],
    [sine2x, sine2xDerivative, 0.37],
    [cosine2x, cosine2xDerivative, 0.37],
    [square, squareDerivative, 0.37],
    [softsign, softsignDerivative, -0.42],
    [exponential, exponentialDerivative, 0.37],
    [clippedExponential, clippedExponentialDerivative, 0.37],
    [softplus, softplusDerivative, -0.42],
    [mish, mishDerivative, 0.37],
  ] as const)('matches a central finite difference', (activation, derivative, value) => {
    const epsilon = 1e-6
    const numerical =
      (activation(value + epsilon) - activation(value - epsilon)) /
      (2 * epsilon)

    expect(derivative(value, activation(value))).toBeCloseTo(numerical, 6)
  })

  test('is stable at saturated sigmoid and softplus inputs', () => {
    expect(sigmoid(-1000)).toBe(0)
    expect(sigmoid(1000)).toBe(1)
    expect(softplus(-1000)).toBe(0)
    expect(softplus(1000)).toBe(1000)
  })

  test('pins nondifferentiable boundary conventions', () => {
    expect(reluDerivative(0, 0)).toBe(0)
    expect(hardSigmoidDerivative(-2.5, 0)).toBe(0.2)
    expect(hardSigmoidDerivative(2.5, 1)).toBe(0.2)
    expect(hardTanhDerivative(-1, -1)).toBe(1)
    expect(hardTanhDerivative(1, 1)).toBe(1)
    expect(clippedExponentialDerivative(1, Math.E)).toBe(Math.E)
    expect(clippedExponentialDerivative(1.01, Math.E)).toBe(0)
    expect(() => stepDerivative(0, 0)).toThrow(/not differentiable/)
    expect(() => absoluteDerivative(0, 0)).toThrow(/not differentiable/)
  })
})

describe('vector activations', () => {
  test('computes stable softmax and log-softmax for typed arrays', () => {
    const probabilities = softmax(new Float64Array([1001, 1000]))
    const logProbabilities = logSoftmax([1001, 1000])

    expect([...probabilities]).toEqual([
      expect.closeTo(0.7310585786, 9),
      expect.closeTo(0.2689414214, 9),
    ])
    expect(Math.exp(logProbabilities[0] as number)).toBeCloseTo(
      probabilities[0] as number,
      13
    )
    expect(Math.exp(logProbabilities[1] as number)).toBeCloseTo(
      probabilities[1] as number,
      13
    )
  })

  test('defines infinite-logit behavior without NaN', () => {
    expect([...softmax([Number.POSITIVE_INFINITY, 0])]).toEqual([1, 0])
    expect([
      ...softmax([Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]),
    ]).toEqual([0.5, 0.5])
    expect([
      ...softmax([Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]),
    ]).toEqual([0.5, 0.5])
    expect(() => softmax([Number.NaN])).toThrow(/must not be NaN/)
  })

  test('supports allocation-free in-place normalization', () => {
    const values = new Float64Array([2, 1, 0])
    softmaxInto(values, values)

    expect(values.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 14)
  })

  test('softmax Jacobian-vector product matches directional differences', () => {
    const logits = new Float64Array([0.5, -0.25, 1.25])
    const direction = new Float64Array([0.3, -0.7, 0.2])
    const probabilities = softmax(logits)
    const analytic = new Float64Array(logits.length)
    softmaxJacobianVectorProductInto(probabilities, direction, analytic)
    const epsilon = 1e-6
    const plus = softmax(
      logits.map(
        (value, index) => value + epsilon * (direction[index] as number)
      )
    )
    const minus = softmax(
      logits.map(
        (value, index) => value - epsilon * (direction[index] as number)
      )
    )

    for (let index = 0; index < logits.length; index++) {
      expect(analytic[index]).toBeCloseTo(
        ((plus[index] as number) - (minus[index] as number)) / (2 * epsilon),
        8
      )
    }
  })
})
