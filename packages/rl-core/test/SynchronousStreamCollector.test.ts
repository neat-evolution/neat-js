import { describe, expect, test } from 'vitest'
import type { BaseStepTransition } from '../src/features/step-agent/core/StepTypes.js'
import { SynchronousStreamCollector } from '../src/features/trajectory/SynchronousStreamCollector.js'

describe('SynchronousStreamCollector', () => {
  test('releases equal chronological trajectories in stream order', () => {
    const collector = new SynchronousStreamCollector<BaseStepTransition>({
      streamCount: 2,
      rolloutLength: 2,
    })
    expect(collector.push(1, transition(10))).toBeNull()
    expect(collector.push(0, transition(1))).toBeNull()
    expect(collector.push(0, transition(2))).toBeNull()
    const batch = collector.push(1, transition(20))

    expect(batch?.trajectories.map(rewards)).toEqual([
      [1, 2],
      [10, 20],
    ])
    expect(rewards(batch?.transitions ?? [])).toEqual([1, 2, 10, 20])
    expect(collector.isEmpty()).toBe(true)
  })

  test('restores bounded partial streams exactly', () => {
    const first = new SynchronousStreamCollector<BaseStepTransition>({
      streamCount: 2,
      rolloutLength: 2,
    })
    first.push(0, transition(1))
    first.push(1, transition(10))
    const restored = new SynchronousStreamCollector<BaseStepTransition>(
      { streamCount: 2, rolloutLength: 2 },
      structuredClone(first.toJSON())
    )

    expect(restored.push(0, transition(2))).toBeNull()
    expect(restored.push(1, transition(20))?.trajectories.map(rewards)).toEqual(
      [
        [1, 2],
        [10, 20],
      ]
    )
  })
})

function transition(reward: number): BaseStepTransition {
  return {
    state: new Float64Array([reward]),
    rawOutput: new Float64Array(0),
    action: new Float64Array(0),
    reward,
    nextState: new Float64Array([reward + 1]),
    terminated: false,
    truncated: false,
  }
}

function rewards(transitions: readonly BaseStepTransition[]): number[] {
  return transitions.map(({ reward }) => reward)
}
