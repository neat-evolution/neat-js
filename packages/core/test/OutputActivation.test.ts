import { describe, expect, test } from 'vite-plus/test'
import { Activation, resolveOutputActivationGroups } from '../src/index.ts'

describe('resolveOutputActivationGroups', () => {
  test('preserves adjacent groups using the same activation', () => {
    expect(
      resolveOutputActivationGroups(
        [
          [2, Activation.Softmax],
          [2, Activation.Softmax],
          [3, Activation.Softmax],
          [1, Activation.Linear],
        ],
        8
      )
    ).toEqual([
      [2, Activation.Softmax],
      [2, Activation.Softmax],
      [3, Activation.Softmax],
      [1, Activation.Linear],
    ])
  })

  test('extends the final group for backward-compatible underspecification', () => {
    expect(resolveOutputActivationGroups([[2, Activation.Softmax]], 4)).toEqual(
      [[4, Activation.Softmax]]
    )
  })

  test('rejects non-positive group counts', () => {
    expect(() =>
      resolveOutputActivationGroups([[0, Activation.Softmax]], 2)
    ).toThrow(/positive integers/)
  })
})
