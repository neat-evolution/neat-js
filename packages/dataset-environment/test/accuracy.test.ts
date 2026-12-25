import { describe, expect, test } from 'vite-plus/test'
import {
  binaryAccuracy,
  oneHotAccuracy,
  roundedAccuracy,
} from '../src/accuracy.ts'

describe('dataset accuracy', () => {
  test('averages shared categorical accuracy across rows', () => {
    expect(
      oneHotAccuracy(
        [
          [1, 0],
          [0, 1],
        ],
        [
          [0.8, 0.2],
          [0.7, 0.3],
        ]
      )
    ).toBe(0.5)
  })

  test('keeps the dataset binary convention that positive means true', () => {
    expect(binaryAccuracy([[1, 0, -1]], [[0.1, 0, 0.2]])).toBeCloseTo(2 / 3)
  })

  test('retains rounded regression accuracy', () => {
    expect(roundedAccuracy([[0.2, 0.8]], [[0.4, 0.6]])).toBe(1)
  })
})
