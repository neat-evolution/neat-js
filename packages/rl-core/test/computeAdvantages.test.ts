import { describe, expect, test } from 'vitest'
import type { ValueTransition } from '../src/features/trajectory/computeAdvantages.js'
import {
  computeGeneralizedAdvantages,
  computeStreamGeneralizedAdvantages,
} from '../src/features/trajectory/computeAdvantages.js'

const transition = (
  reward: number,
  valueEstimate: number,
  nextValueEstimate: number,
  terminated: boolean,
  truncated: boolean
): ValueTransition => ({
  state: new Float64Array(0),
  rawOutput: new Float64Array(0),
  action: new Float64Array(0),
  reward,
  nextState: new Float64Array(0),
  terminated,
  truncated,
  valueEstimate,
  nextValueEstimate,
})

describe('computeGeneralizedAdvantages', () => {
  test('never bootstraps a terminated transition', () => {
    const advantages = computeGeneralizedAdvantages(
      [transition(2, 3, 10, true, false)],
      { discountFactor: 0.9, lambda: 0.95 }
    )

    expect(advantages[0]).toBeCloseTo(-1, 12)
  })

  test('bootstraps a truncated transition at its final next state', () => {
    const advantages = computeGeneralizedAdvantages(
      [transition(2, 3, 10, false, true)],
      { discountFactor: 0.9, lambda: 0.95 }
    )

    expect(advantages[0]).toBeCloseTo(8, 12)
  })

  test('bootstraps truncations without carrying GAE into the next episode', () => {
    const firstEpisode = [
      transition(1, 0, 0, false, false),
      transition(2, 0, 10, false, true),
    ]
    const secondEpisode = [transition(100, 0, 0, true, false)]
    const config = { discountFactor: 1, lambda: 1 }

    const expected = [
      ...computeGeneralizedAdvantages(firstEpisode, config),
      ...computeGeneralizedAdvantages(secondEpisode, config),
    ]
    const combined = computeGeneralizedAdvantages(
      [...firstEpisode, ...secondEpisode],
      config
    )

    expect(Array.from(combined)).toEqual(expected)
    expect(Array.from(combined)).toEqual([13, 12, 100])
  })

  test('never carries an ordinary rollout cutoff across streams', () => {
    const advantages = computeStreamGeneralizedAdvantages(
      [
        [transition(1, 0, 10, false, false)],
        [transition(100, 0, 20, false, false)],
      ],
      { discountFactor: 1, lambda: 1 }
    )

    expect(Array.from(advantages)).toEqual([11, 120])
  })
})
