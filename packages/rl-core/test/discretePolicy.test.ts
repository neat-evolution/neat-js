import { describe, expect, test, vi } from 'vitest'

import {
  createPPOEvaluationAgent,
  resolveDiscretePolicy,
  validateDiscretePolicyOutput,
} from '../src/features/policy/DiscretePolicy.js'

describe('discrete PPO policy contract', () => {
  test('resolves categorical and factored policy layouts explicitly', () => {
    expect(
      resolveDiscretePolicy({ kind: 'categorical', categories: 3 })
    ).toEqual({
      factorSizes: [3],
      policyOutputCount: 3,
      totalOutputCount: 4,
    })
    expect(
      resolveDiscretePolicy({ kind: 'multi-categorical', factors: [2, 2, 3] })
    ).toEqual({
      factorSizes: [2, 2, 3],
      policyOutputCount: 7,
      totalOutputCount: 8,
    })
  })

  test.each([
    { output: [0.5, 0.5], message: 'exactly 3 outputs' },
    { output: [0.5, Number.NaN, 0], message: 'finite' },
    { output: [1.1, -0.1, 0], message: 'between 0 and 1' },
    { output: [0.6, 0.6, 0], message: 'sum to 1' },
  ])('rejects invalid categorical output: $message', ({ output, message }) => {
    expect(() =>
      validateDiscretePolicyOutput(
        new Float64Array(output),
        { kind: 'categorical', categories: 2 },
        'fixture'
      )
    ).toThrow(message)
  })

  test('validates every factored probability group independently', () => {
    expect(() =>
      validateDiscretePolicyOutput(
        new Float64Array([0.5, 0.5, 0.8, 0.3, 0]),
        { kind: 'multi-categorical', factors: [2, 2] },
        'fixture'
      )
    ).toThrow('factor 1')
  })

  test('selects deterministic actions without consuming random numbers', () => {
    const forward = vi.fn(
      () => new Float64Array([0.2, 0.8, 0.7, 0.3, 0.1, 0.2, 0.7, 4])
    )
    const agent = createPPOEvaluationAgent(
      { forward, forwardBatch: () => [] },
      { kind: 'multi-categorical', factors: [2, 2, 3] }
    )

    expect(Array.from(agent.act(new Float64Array([1])))).toEqual([
      0, 1, 1, 0, 0, 0, 1,
    ])
    agent.completeStep({
      reward: 0,
      nextState: new Float64Array([0]),
      terminated: true,
      truncated: false,
    })
    agent.startEpisode({ episodeIndex: 0 })
    agent.endEpisode({
      fitness: 0,
      episodeReturn: 0,
      totalSteps: 1,
      terminated: true,
    })
    agent.finalize()
    expect(forward).toHaveBeenCalledOnce()
  })
})
