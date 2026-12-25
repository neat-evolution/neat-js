import { describe, expect, test } from 'vite-plus/test'
import {
  Activation,
  assertOutputActivation,
  resolveOutputActivationGroups,
} from '../src/index.ts'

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

describe('assertOutputActivation', () => {
  const check = (
    spec: Parameters<typeof assertOutputActivation>[1],
    outputs: number
  ) => assertOutputActivation('outputActivation', spec, outputs)

  test('refuses a softmax over one output, and names the option', () => {
    expect(() => check(Activation.Softmax, 1)).toThrow(
      /Output 0 .*`outputActivation`/
    )
  })

  test('finds a group of one between others, or left over at the end', () => {
    expect(() =>
      check(
        [
          [2, Activation.Tanh],
          [1, Activation.Softmax],
          [2, Activation.Softmax],
        ],
        5
      )
    ).toThrow('Output 2')
    expect(() =>
      check(
        [
          [3, Activation.Softmax],
          [3, Activation.Softmax],
        ],
        4
      )
    ).toThrow('Output 3')
  })

  test('accepts larger groups, and one output with another activation', () => {
    expect(() => check(Activation.Softmax, 2)).not.toThrow()
    expect(() => check([[1, Activation.Softmax]], 3)).not.toThrow()
    expect(() => check(Activation.Sigmoid, 1)).not.toThrow()
  })
})
