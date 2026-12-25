import { describe, expect, test } from 'vite-plus/test'

import { softmax } from '../src/index.ts'

describe('softmax', () => {
  test('is stable for extreme logits', () => {
    const probabilities = softmax([1001, 1000])

    expect(probabilities[0]).toBeCloseTo(0.7310585786, 9)
    expect(probabilities[1]).toBeCloseTo(0.2689414214, 9)
    expect((probabilities[0] as number) + (probabilities[1] as number)).toBe(1)
  })

  test('handles infinite logits without producing NaN', () => {
    expect(softmax([Number.POSITIVE_INFINITY, 0])).toEqual([1, 0])
    expect(
      softmax([Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY])
    ).toEqual([0.5, 0.5])
  })
})
