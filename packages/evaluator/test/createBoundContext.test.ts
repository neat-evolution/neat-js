import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import { createBoundContext } from '../src/createBoundContext.js'

function createExecutor(): StaticExecutor {
  return {
    forward: () => new Float64Array(0),
    forwardBatch: () => [],
  }
}

describe('createBoundContext', () => {
  test('correlates fitness and telemetry by executor', async () => {
    const first = createExecutor()
    const second = createExecutor()
    const third = createExecutor()
    const context = createBoundContext({ rng: createRNG('correlate') }, [
      first,
      second,
      third,
    ])
    context.recordTelemetry(second, 'episode.return', 7)
    context.recordTelemetry(first, 'episode.return', 3)
    context.recordTelemetry(first, 'episode.count', 1)

    await expect(context.finalize([11, 13, 17])).resolves.toEqual([
      {
        fitness: 11,
        telemetry: { 'episode.return': 3, 'episode.count': 1 },
      },
      { fitness: 13, telemetry: { 'episode.return': 7 } },
      { fitness: 17 },
    ])
  })

  test('flushes buffered metrics before it resolves', async () => {
    let flushes = 0
    const context = createBoundContext(
      {
        rng: createRNG('metric-flush'),
        telemetry: {
          wants: () => true,
          record: () => {},
          flush: () => {
            flushes++
          },
          toJSON: () => ({ wantedMetrics: ['metric'], bufferCapacity: 4 }),
        },
      },
      [createExecutor()]
    )

    await context.finalize([1])
    expect(flushes).toBe(1)
  })

  test('rejects misaligned, non-finite, and repeated scores', async () => {
    const create = () =>
      createBoundContext({ rng: createRNG('invalid') }, [createExecutor()])

    await expect(create().finalize([1, 2])).rejects.toThrow(
      'Expected 1 fitness scores, received 2'
    )
    await expect(create().finalize([Number.NaN])).rejects.toThrow(
      'Fitness must be finite at evaluation index 0'
    )
    const context = create()
    await context.finalize([1])
    await expect(context.finalize([1])).rejects.toThrow('already finalized')
  })
})
