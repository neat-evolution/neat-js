import { describe, expect, test } from 'vitest'

import {
  createRunningMeanVariance,
  restoreRunningMeanVariance,
} from '../src/features/normalization/RunningMeanVariance.js'

describe('RunningMeanVariance', () => {
  test('matches population moments and restores exact continuation', () => {
    const uninterrupted = createRunningMeanVariance(2)
    const resumedPrefix = createRunningMeanVariance(2)
    for (const sample of [new Float64Array([1, 3]), new Float64Array([2, 5])]) {
      uninterrupted.update(sample)
      resumedPrefix.update(sample)
    }
    const resumed = restoreRunningMeanVariance(resumedPrefix.toJSON())
    const tail = new Float64Array([6, 7])
    uninterrupted.update(tail)
    resumed.update(tail)

    expect(resumed.toJSON()).toEqual(uninterrupted.toJSON())
    expect(Array.from(uninterrupted.mean)).toEqual([3, 5])
    expect(Array.from(uninterrupted.variance)).toEqual([14 / 3, 8 / 3])
  })

  test('normalizes into caller-owned storage with clipping', () => {
    const moments = createRunningMeanVariance(1)
    moments.update(new Float64Array([0]))
    moments.update(new Float64Array([2]))
    const output = new Float64Array(1)
    expect(moments.normalize(new Float64Array([10]), output, 2, 1e-8)).toBe(
      output
    )
    expect(output[0]).toBe(2)
  })

  test('rejects non-finite samples and incompatible state', () => {
    const moments = createRunningMeanVariance(2)
    expect(() => moments.update(new Float64Array([0, Number.NaN]))).toThrow(
      'finite'
    )
    expect(() => moments.update(new Float64Array([0]))).toThrow('dimension 2')
    const state = moments.toJSON()
    expect(() =>
      restoreRunningMeanVariance({
        ...state,
        version: 99,
      } as unknown as typeof state)
    ).toThrow('version')
  })

  test('rejects invalid updates without partially mutating running state', () => {
    const moments = createRunningMeanVariance(2)
    moments.update(new Float64Array([1, 2]))
    const before = moments.toJSON()

    expect(() => moments.update(new Float64Array([3, Number.NaN]))).toThrow(
      'finite'
    )
    expect(moments.toJSON()).toEqual(before)

    expect(() =>
      moments.update(new Float64Array([Number.MAX_VALUE, -Number.MAX_VALUE]))
    ).toThrow('finite')
    expect(moments.toJSON()).toEqual(before)
  })
})
