import { describe, expect, test } from 'vite-plus/test'

import {
  absolute,
  clippedExponential,
  cosine2x,
  elu,
  exponential,
  gaussian,
  gelu,
  hardSigmoid,
  hardTanh,
  identity,
  leakyRelu,
  mish,
  offsetGaussian,
  relu,
  sigmoid,
  silu,
  sine2x,
  softmax,
  softmaxInto,
  softplus,
  softsign,
  square,
  step,
  tanh,
} from '../../src/activation/index.js'

describe('scalar activations', () => {
  test.each([
    [identity, 0.37, 0.37],
    [step, 0.37, 1],
    [step, 0, 0],
    [relu, 0.37, 0.37],
    [relu, -0.42, 0],
    [leakyRelu, -0.42, -0.0042],
    [elu, -0.42, Math.exp(-0.42) - 1],
    [sigmoid, Math.log(3), 0.75],
    [silu, Math.log(3), 0.75 * Math.log(3)],
    [hardSigmoid, 0.5, 0.6],
    [hardSigmoid, 3, 1],
    [hardSigmoid, -3, 0],
    [tanh, 0.5 * Math.log(3), 0.5],
    [hardTanh, 1.5, 1],
    [hardTanh, -1.5, -1],
    [gaussian, 0.4, Math.exp(-1)],
    [offsetGaussian, 0.4, 2 * Math.exp(-1) - 1],
    [gelu, 20, 20],
    [gelu, -20, 0],
    [gelu, 1, 0.8411919906082768],
    [sine2x, Math.PI / 4, 1],
    [cosine2x, Math.PI / 2, -1],
    [square, -0.5, 0.25],
    [absolute, -0.42, 0.42],
    [softsign, -1, -0.5],
    [exponential, 1, Math.E],
    [clippedExponential, 2, Math.E],
    [softplus, 0, Math.LN2],
    [mish, 1, Math.tanh(Math.log(1 + Math.E))],
  ] as const)(
    'case %# maps to its reference value',
    (activation, input, output) => {
      expect(activation(input)).toBeCloseTo(output, 12)
    }
  )

  test('is stable at saturated sigmoid and softplus inputs', () => {
    expect(sigmoid(-1000)).toBe(0)
    expect(sigmoid(1000)).toBe(1)
    expect(softplus(-1000)).toBe(0)
    expect(softplus(1000)).toBe(1000)
  })
})

describe('vector activations', () => {
  test('computes stable softmax for typed arrays', () => {
    const probabilities = softmax(new Float64Array([1001, 1000]))

    expect([...probabilities]).toEqual([
      expect.closeTo(0.7310585786, 9),
      expect.closeTo(0.2689414214, 9),
    ])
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
})
