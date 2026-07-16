import { describe, expect, test } from 'vitest'

import { TrajectoryBatchCollector } from '../src/features/trajectory/TrajectoryBatchCollector.js'

describe('TrajectoryBatchCollector configuration', () => {
  test.each([
    {
      config: { rolloutLength: 0, batchTransitions: 1 },
      message: 'Trajectory rollout length must be a positive integer',
    },
    {
      config: { rolloutLength: 'episode' as const, batchTransitions: 0 },
      message: 'Trajectory batch transitions must be a positive integer',
    },
    {
      config: {
        rolloutLength: 'episode' as const,
        batchTransitions: 1,
        minRolloutLength: 0,
      },
      message: 'Trajectory minimum rollout length must be a positive integer',
    },
    {
      config: {
        rolloutLength: 2,
        batchTransitions: 2,
        minRolloutLength: 3,
      },
      message: 'Trajectory minimum rollout length cannot exceed rollout length',
    },
  ])('rejects invalid config: $message', ({ config, message }) => {
    expect(() => new TrajectoryBatchCollector(config)).toThrow(message)
  })
})
