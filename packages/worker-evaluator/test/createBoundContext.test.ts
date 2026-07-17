import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { createBoundContext } from '../src/worker/createBoundContext.js'

describe('worker createBoundContext', () => {
  test('re-exports the shared transaction lifecycle context', async () => {
    const context = createBoundContext({ rng: createRNG('worker-finalize') })
    const events: string[] = []
    const executor = {
      forward: () => new Float64Array(0),
      forwardBatch: () => [],
    }
    context.executorMap.set(executor, 0)
    context.scheduleEvaluationFinalizer(executor, () => {
      events.push('finalize')
    })

    await expect(context.finalize([1])).resolves.toEqual([{ fitness: 1 }])
    expect(events).toEqual(['finalize'])
  })
})
