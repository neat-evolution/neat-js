import type { StaticExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import { computePolicyKLDivergence } from '../src/index.js'

function executor(output: readonly number[]): StaticExecutor {
  return {
    forward: () => Float64Array.from(output),
    forwardBatch: () => [],
  }
}

describe('policy KL divergence', () => {
  test('is zero for identical categorical policies', () => {
    expect(
      computePolicyKLDivergence(
        executor([0.25, 0.75, 0]),
        executor([0.25, 0.75, 4]),
        [[1], [2]],
        { kind: 'categorical', categories: 2 }
      )
    ).toEqual({ samples: 2, mean: 0, maximum: 0 })
  })

  test('adds factor KL values and reports the maximum probe', () => {
    const result = computePolicyKLDivergence(
      executor([0.5, 0.5, 0.25, 0.75, 0]),
      executor([0.75, 0.25, 0.5, 0.5, 1]),
      [[1]],
      { kind: 'multi-categorical', factors: [2, 2] }
    )
    const expected =
      0.5 * Math.log(0.5 / 0.75) +
      0.5 * Math.log(0.5 / 0.25) +
      0.25 * Math.log(0.25 / 0.5) +
      0.75 * Math.log(0.75 / 0.5)

    expect(result.samples).toBe(1)
    expect(result.mean).toBeCloseTo(expected, 14)
    expect(result.maximum).toBeCloseTo(expected, 14)
  })

  test('rejects empty probes and invalid policy outputs', () => {
    expect(() =>
      computePolicyKLDivergence(
        executor([0.5, 0.5, 0]),
        executor([0.5, 0.5, 0]),
        [],
        { kind: 'categorical', categories: 2 }
      )
    ).toThrow(/at least one observation/)
    expect(() =>
      computePolicyKLDivergence(
        executor([0.5, 0.5, 0]),
        executor([0.8, 0.8, 0]),
        [[1]],
        { kind: 'categorical', categories: 2 }
      )
    ).toThrow(/sum to 1/)
  })
})
