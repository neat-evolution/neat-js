import { explainedVariance } from '@neat-evolution/ml-core/metric'
import { describe, expect, test } from 'vitest'

import { computePPOSample } from '../src/features/policy-gradient/computePPOSample.js'

function finiteDifference(
  evaluate: (probabilities: Float64Array, value: number) => number,
  probabilities: Float64Array,
  value: number,
  probabilityIndex: number | undefined
): number {
  const epsilon = 1e-6
  const plus = Float64Array.from(probabilities)
  const minus = Float64Array.from(probabilities)
  let plusValue = value
  let minusValue = value
  if (probabilityIndex === undefined) {
    plusValue += epsilon
    minusValue -= epsilon
  } else {
    plus[probabilityIndex] = (plus[probabilityIndex] as number) + epsilon
    minus[probabilityIndex] = (minus[probabilityIndex] as number) - epsilon
  }
  return (
    (evaluate(plus, plusValue) - evaluate(minus, minusValue)) / (2 * epsilon)
  )
}

describe('computePPOSample', () => {
  test('keeps rare-action PPO gradients finite in softmax-logit space', () => {
    const sample = computePPOSample({
      action: new Float64Array([0, 1]),
      currentProbabilities: new Float64Array([1, 0]),
      currentLogProbabilities: new Float64Array([0, -2_000]),
      oldActionLogProbability: -2_000,
      advantage: 1,
      currentValueEstimate: 0,
      oldValueEstimate: 0,
      returnTarget: 0,
      clipRange: 0.1,
      entropyCoefficient: 0,
      valueLossCoefficient: 0,
      gradientSpace: 'softmax-logit',
    })

    expect(sample.ratio).toBe(1)
    expect(Array.from(sample.errors)).toEqual([1, -1])
    expect(Array.from(sample.errors).every(Number.isFinite)).toBe(true)
    expect(Number.isFinite(sample.loss.total)).toBe(true)
  })

  test('keeps an extreme positive likelihood ratio finite', () => {
    const sample = computePPOSample({
      action: new Float64Array([1, 0]),
      currentProbabilities: new Float64Array([1, 0]),
      currentLogProbabilities: new Float64Array([0, -2_000]),
      oldActionLogProbability: -2_000,
      advantage: -1,
      currentValueEstimate: 0,
      oldValueEstimate: 0,
      returnTarget: 0,
      clipRange: 0.2,
      entropyCoefficient: 0,
      valueLossCoefficient: 0.5,
      gradientSpace: 'softmax-logit',
    })

    expect(Number.isFinite(sample.ratio)).toBe(true)
    expect(Number.isFinite(sample.approximateKL)).toBe(true)
    expect(Number.isFinite(sample.loss.total)).toBe(true)
    expect(Array.from(sample.errors).every(Number.isFinite)).toBe(true)
  })

  test('matches the combined categorical policy, entropy, and critic objective', () => {
    const probabilities = new Float64Array([0.55, 0.45])
    const options = {
      action: new Float64Array([1, 0]),
      oldActionLogProbability: Math.log(0.5),
      advantage: 0.7,
      oldValueEstimate: 0.1,
      returnTarget: 0.8,
      clipRange: 0.2,
      entropyCoefficient: 0.03,
      valueLossCoefficient: 0.5,
    }
    const result = computePPOSample({
      ...options,
      currentProbabilities: probabilities,
      currentValueEstimate: 0.2,
    })
    const evaluate = (currentProbabilities: Float64Array, value: number) =>
      computePPOSample({
        ...options,
        currentProbabilities,
        currentValueEstimate: value,
      }).loss.total

    expect(result.errors[0]).toBeCloseTo(
      finiteDifference(evaluate, probabilities, 0.2, 0),
      8
    )
    expect(result.errors[1]).toBeCloseTo(
      finiteDifference(evaluate, probabilities, 0.2, 1),
      8
    )
    expect(result.valueError).toBeCloseTo(
      finiteDifference(evaluate, probabilities, 0.2, undefined),
      8
    )
    expect(result.ratio).toBeCloseTo(1.1, 12)
    expect(result.approximateKL).toBeCloseTo(1.1 - 1 - Math.log(1.1), 12)
    expect(result.clipFraction).toBe(0)
    expect(result.loss.entropy).toBeGreaterThan(0)
    expect(result.loss.total).toBeCloseTo(
      result.loss.policy +
        result.loss.value -
        options.entropyCoefficient * result.loss.entropy,
      12
    )
  })

  test('uses one joint likelihood ratio for a 2/2/3 factored action', () => {
    const probabilities = new Float64Array([0.6, 0.4, 0.3, 0.7, 0.2, 0.5, 0.3])
    const action = new Float64Array([1, 0, 0, 1, 0, 1, 0])
    const oldActionLogProbability =
      Math.log(0.5) + Math.log(0.5) + Math.log(0.4)
    const result = computePPOSample({
      action,
      currentProbabilities: probabilities,
      oldActionLogProbability,
      advantage: -0.4,
      currentValueEstimate: -0.1,
      oldValueEstimate: -0.2,
      returnTarget: 0.3,
      clipRange: 0.5,
      entropyCoefficient: 0.01,
      valueLossCoefficient: 0.5,
      factorSizes: [2, 2, 3],
    })

    expect(result.ratio).toBeCloseTo((0.6 * 0.7 * 0.5) / (0.5 * 0.5 * 0.4), 12)
    expect(result.errors).toHaveLength(7)
    expect(result.loss.entropy).toBeGreaterThan(0)
  })

  test('differentiates the active clipped-value branch and leaves a saturated branch flat', () => {
    const base = {
      action: new Float64Array([1, 0]),
      currentProbabilities: new Float64Array([0.5, 0.5]),
      oldActionLogProbability: Math.log(0.5),
      advantage: 0,
      oldValueEstimate: 0,
      returnTarget: 1,
      clipRange: 0.2,
      valueClipRange: 0.2,
      entropyCoefficient: 0,
      valueLossCoefficient: 1,
    }

    const clippedDominates = computePPOSample({
      ...base,
      currentValueEstimate: 0.9,
    })
    expect(clippedDominates.valueClipped).toBe(true)
    expect(clippedDominates.valueError).toBe(0)
    expect(clippedDominates.loss.value).toBeCloseTo(0.32, 12)

    const ordinaryDominates = computePPOSample({
      ...base,
      currentValueEstimate: -0.5,
    })
    expect(ordinaryDominates.valueClipped).toBe(false)
    expect(ordinaryDominates.valueError).toBeCloseTo(-1.5, 12)
    expect(ordinaryDominates.loss.value).toBeCloseTo(1.125, 12)
  })

  test('computes explained variance and handles constant targets', () => {
    expect(
      explainedVariance(
        new Float64Array([1, 2, 4]),
        new Float64Array([1, 2, 3])
      )
    ).toBeCloseTo(2 / 3, 12)
    expect(
      explainedVariance(new Float64Array([0, 1]), new Float64Array([1, 1]))
    ).toBe(0)
  })
})
