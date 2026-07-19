import { describe, expect, test } from 'vitest'
import {
  normalizeScalarSchedule,
  scalarScheduleValueAt,
} from '../src/features/schedule/ScalarSchedule.js'

describe('RL scalar schedule policy', () => {
  test('delegates cosine warmup and decay to the shared evaluator', () => {
    const schedule = normalizeScalarSchedule(
      {
        kind: 'cosine-decay',
        initialValue: 0.2,
        finalValue: 0.05,
        totalSteps: 2,
        warmup: { initialValue: 0, steps: 1 },
      },
      'PPO clip range'
    )

    expect(
      [0, 1, 2, 3].map((step) => scalarScheduleValueAt(schedule, step))
    ).toEqual([0, 0.2, expect.closeTo(0.125, 14), expect.closeTo(0.05, 14)])
  })

  test('retains RL-specific nonnegative validation', () => {
    expect(() =>
      normalizeScalarSchedule(
        {
          kind: 'linear',
          initialValue: 0.2,
          finalValue: -0.1,
          totalSteps: 10,
        },
        'PPO clip range'
      )
    ).toThrow(/non-negative/)
  })
})
