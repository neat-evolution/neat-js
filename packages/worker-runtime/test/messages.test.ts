import { describe, expect, it } from 'vitest'

import {
  createActions,
  createMessages,
  isWorkerAction,
  isWorkerMessage,
} from '../src/index.js'

describe('message compatibility helpers', () => {
  it('retains nested creator and type-only message compatibility', () => {
    const messages = createMessages({
      jobs: {
        run: (value: number) => ({ value }),
      },
    }) as {
      jobs: { run: (value: number) => { type: string; payload: unknown } }
    }
    const actions = createActions({ ping: () => null }) as {
      ping: () => { type: string; payload: unknown }
    }

    expect(messages.jobs.run(3)).toEqual({
      type: 'jobs/run',
      payload: { value: 3 },
    })
    expect(actions.ping()).toEqual({ type: 'ping', payload: null })
    expect(isWorkerMessage({ type: '__WORKER_READY__' })).toBe(true)
    expect(isWorkerAction({ type: '__WORKER_READY__' })).toBe(true)
  })
})
