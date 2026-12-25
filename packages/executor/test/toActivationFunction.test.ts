import { Activation } from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import { toActivationFunction } from '../src/index.ts'

describe('Rust-compatible CPPN activations', () => {
  test.each([-1, -0.4, 0, 0.25, 0.8])(
    'evaluates Gaussian and OffsetGaussian at x=%f',
    (x) => {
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
    }
  )

  test('keeps Linear unbounded and uses HardTanh for the legacy clamp', () => {
    expect(toActivationFunction(Activation.Linear)(2)).toBe(2)
    expect(toActivationFunction(Activation.HardTanh)(2)).toBe(1)
  })
})
