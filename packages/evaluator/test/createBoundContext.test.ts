import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { createBoundContext } from '../src/createBoundContext.js'

function createRecordingExecutor(events: string[]): TrainableExecutor {
  return {
    forward: () => new Float64Array(0),
    forwardBatch: () => [],
    backward() {},
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
    getWeightGradients: () => new Float64Array(0),
    createSnapshot() {
      return this
    },
    getUpdatedActions() {
      events.push('writeback')
      return { actions: [] }
    },
  }
}

describe('createBoundContext', () => {
  test('runs each evaluation finalizer once even without writeback', () => {
    const context = createBoundContext({ rng: createRNG('finalize-only') })
    const events: string[] = []
    context.scheduleEvaluationFinalizer(() => events.push('finalize'))

    expect(context.flush()).toBeUndefined()
    expect(context.flush()).toBeUndefined()
    expect(events).toEqual(['finalize'])
  })

  test('finalizes training before collecting Lamarckian writeback', () => {
    const context = createBoundContext({ rng: createRNG('finalize-writeback') })
    const events: string[] = []
    const executor = createRecordingExecutor(events)
    context.executorMap.set(executor, 0)
    context.scheduleWriteback(executor)
    context.scheduleEvaluationFinalizer(() => events.push('finalize'))

    expect(context.flush()?.get(0)).toEqual({ actions: [] })
    expect(events).toEqual(['finalize', 'writeback'])
  })
})
