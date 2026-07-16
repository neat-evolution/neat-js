import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { createBoundContext } from '../src/worker/createBoundContext.js'

describe('worker createBoundContext', () => {
  test('runs each evaluation finalizer once without a Lamarckian writeback', () => {
    const context = createBoundContext({ rng: createRNG('worker-finalize') })
    const events: string[] = []
    context.scheduleEvaluationFinalizer(() => events.push('finalize'))

    expect(context.flush()).toBeUndefined()
    expect(context.flush()).toBeUndefined()
    expect(events).toEqual(['finalize'])
  })
})
