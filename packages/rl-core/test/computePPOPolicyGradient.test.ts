import { describe, expect, test } from 'vitest'

import { computeActionLogProbability } from '../src/features/policy-gradient/actionLogProbabilities.js'
import { computePPOPolicyGradient } from '../src/features/policy-gradient/computePPOPolicyGradient.js'

const surrogateLoss = (
  action: Float64Array,
  currentProbabilities: Float64Array,
  oldActionLogProbability: number,
  advantage: number,
  clipEpsilon: number
): number => {
  const ratio = Math.exp(
    computeActionLogProbability(action, currentProbabilities) -
      oldActionLogProbability
  )
  const clippedRatio = Math.min(
    Math.max(ratio, 1 - clipEpsilon),
    1 + clipEpsilon
  )
  return -Math.min(ratio * advantage, clippedRatio * advantage)
}

describe('computePPOPolicyGradient', () => {
  test('matches the single-categorical unclipped surrogate derivative', () => {
    const action = new Float64Array([1, 0])
    const current = new Float64Array([0.45, 0.55])
    const oldLogProbability = Math.log(0.5)
    const advantage = -2
    const clipEpsilon = 0.2
    const result = computePPOPolicyGradient({
      action,
      currentProbabilities: current,
      oldActionLogProbability: oldLogProbability,
      advantage,
      clipEpsilon,
    })
    const epsilon = 1e-6
    const plus = Float64Array.from(current)
    const minus = Float64Array.from(current)
    plus[0] = (plus[0] as number) + epsilon
    minus[0] = (minus[0] as number) - epsilon
    const numerical =
      (surrogateLoss(action, plus, oldLogProbability, advantage, clipEpsilon) -
        surrogateLoss(
          action,
          minus,
          oldLogProbability,
          advantage,
          clipEpsilon
        )) /
      (2 * epsilon)

    expect(result.ratio).toBeCloseTo(0.9, 12)
    expect(result.clipped).toBe(false)
    expect(result.errors[0]).toBeCloseTo(numerical, 8)
    expect(result.errors[1]).toBe(0)
  })

  test('uses the joint ratio for every selected grouped factor', () => {
    const action = new Float64Array([1, 0, 1, 0])
    const current = new Float64Array([0.8, 0.2, 0.3, 0.7])
    const oldLogProbability = Math.log(0.5) + Math.log(0.5)
    const advantage = 1
    const clipEpsilon = 0.2
    const result = computePPOPolicyGradient({
      action,
      currentProbabilities: current,
      oldActionLogProbability: oldLogProbability,
      advantage,
      clipEpsilon,
      factorSizes: [2, 2],
    })

    expect(result.ratio).toBeCloseTo(0.96, 12)
    expect(result.errors[0]).toBeCloseTo(-1.2, 12)
    expect(result.errors[1]).toBe(0)
    expect(result.errors[2]).toBeCloseTo(-3.2, 12)
    expect(result.errors[3]).toBe(0)

    for (const chosenIndex of [0, 2]) {
      const epsilon = 1e-6
      const plus = Float64Array.from(current)
      const minus = Float64Array.from(current)
      plus[chosenIndex] = (plus[chosenIndex] as number) + epsilon
      minus[chosenIndex] = (minus[chosenIndex] as number) - epsilon
      const numerical =
        (surrogateLoss(
          action,
          plus,
          oldLogProbability,
          advantage,
          clipEpsilon
        ) -
          surrogateLoss(
            action,
            minus,
            oldLogProbability,
            advantage,
            clipEpsilon
          )) /
        (2 * epsilon)
      expect(result.errors[chosenIndex]).toBeCloseTo(numerical, 8)
    }
  })

  test.each([
    { advantage: 1, current: [0.8, 0.8] },
    { advantage: -1, current: [0.2, 0.2] },
  ])('returns zero on the active clipped branch: $advantage', (testCase) => {
    const result = computePPOPolicyGradient({
      action: new Float64Array([1, 0, 1, 0]),
      currentProbabilities: new Float64Array([
        testCase.current[0] as number,
        1 - (testCase.current[0] as number),
        testCase.current[1] as number,
        1 - (testCase.current[1] as number),
      ]),
      oldActionLogProbability: Math.log(0.5) + Math.log(0.5),
      advantage: testCase.advantage,
      clipEpsilon: 0.2,
      factorSizes: [2, 2],
    })

    expect(result.clipped).toBe(true)
    expect(Array.from(result.errors)).toEqual([0, 0, 0, 0])
  })
})
