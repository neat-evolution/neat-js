import { describe, expect, test } from 'vite-plus/test'

import { binaryAccuracy, categoricalAccuracy } from '../src/metric/index.js'

describe('accuracy metrics', () => {
  test('scores binary predictions at a threshold', () => {
    expect(binaryAccuracy([0.9, 0.2, 0.49, 0.5], [1, 0, 1, 1])).toBe(0.75)
  })

  test('scores categorical predictions by largest value', () => {
    expect(categoricalAccuracy([0.1, 0.7, 0.2], [0, 1, 0])).toBe(1)
    expect(categoricalAccuracy([0.1, 0.7, 0.2], [0, 0, 1])).toBe(0)
  })

  test('declares empty, shape, and nonfinite behavior', () => {
    expect(binaryAccuracy([], [])).toBe(0)
    expect(() => categoricalAccuracy([], [])).toThrow(/requires a category/)
    expect(() => binaryAccuracy([1], [1, 2])).toThrow(/aligned/)
    expect(() => binaryAccuracy([Number.NaN], [0])).toThrow(/finite/)
  })
})
