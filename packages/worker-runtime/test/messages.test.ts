import { describe, expect, it } from 'vite-plus/test'

import { createMessage, isWorkerMessage } from '../src/index.js'

describe('typed messages', () => {
  it('creates payload and metadata from typed arguments', () => {
    const request = createMessage(
      'jobs/run',
      (value: number, _priority: number) => ({ value }),
      (_value: number, priority: number) => ({ priority })
    )

    expect(request(3, 7)).toEqual({
      type: 'jobs/run',
      payload: { value: 3 },
      meta: { priority: 7 },
    })
    expect(isWorkerMessage({ type: '__WORKER_READY__' })).toBe(true)
    expect(isWorkerMessage({ payload: null })).toBe(false)
  })
})
