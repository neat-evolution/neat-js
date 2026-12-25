import { describe, expect, it, vi } from 'vite-plus/test'

import {
  HandlerBase,
  WORKER_READY,
  WorkerCallTimeoutError,
} from '../src/index.js'
import { FakeWorkerContext, responseTo } from './fakes.js'

describe('HandlerBase', () => {
  it('requires explicit readiness and sends it once', () => {
    const context = new FakeWorkerContext()
    const handler = new HandlerBase(context)
    expect(context.posted).toEqual([])

    handler.ready()
    handler.ready()
    expect(context.posted).toEqual([{ type: WORKER_READY, payload: null }])
    handler.close()
  })

  it('automatically replies with returned values and thrown errors', async () => {
    const context = new FakeWorkerContext()
    const handler = new HandlerBase(context)
    handler.register('DOUBLE', (payload) => Number(payload) * 2)
    handler.register('FAIL', () => {
      throw new TypeError('worker failure')
    })

    context.emit('message', {
      type: 'DOUBLE',
      payload: 4,
      meta: { callId: 'success' },
    })
    await vi.waitFor(() => {
      expect(context.posted[0]).toMatchObject({
        type: 'RESPONSE',
        payload: 8,
        meta: { callId: 'success', isResponse: true },
      })
    })

    context.emit('message', {
      type: 'FAIL',
      payload: null,
      meta: { callId: 'failure' },
    })
    await vi.waitFor(() => {
      expect(context.posted[1]).toMatchObject({
        type: 'RESPONSE_ERROR',
        error: true,
        payload: { name: 'TypeError', message: 'worker failure' },
        meta: { callId: 'failure', isResponse: true },
      })
    })
    handler.close()
  })

  it('still answers when the error cannot be copied to another thread', async () => {
    const context = new FakeWorkerContext()
    context.postHandler = (message) => {
      structuredClone(message)
    }
    const handler = new HandlerBase(context)
    handler.register('FAIL', () => {
      throw Object.assign(new TypeError('worker failure'), { retry: () => {} })
    })

    context.emit('message', {
      type: 'FAIL',
      payload: null,
      meta: { callId: 'failure' },
    })
    await vi.waitFor(() => {
      const reply = context.posted.at(-1)
      expect(reply?.payload).toEqual({
        name: 'TypeError',
        message: 'worker failure',
        stack: expect.any(String),
      })
    })
    handler.close()
  })

  it('returns a protocol error for a missing operation instead of hanging', async () => {
    const context = new FakeWorkerContext()
    const handler = new HandlerBase(context)

    context.emit('message', {
      type: 'UNKNOWN',
      payload: null,
      meta: { callId: 'missing' },
    })
    await vi.waitFor(() => {
      expect(context.posted[0]).toMatchObject({
        type: 'RESPONSE_ERROR',
        error: true,
        payload: {
          name: 'WorkerProtocolError',
          message: 'No worker handler registered for UNKNOWN',
        },
      })
    })
    handler.close()
  })

  it('settles worker-to-parent calls and ignores late responses', async () => {
    vi.useFakeTimers()
    const context = new FakeWorkerContext()
    let request = context.posted[0]
    context.postHandler = (message) => {
      request = message
    }
    const handler = new HandlerBase(context, { callTimeoutMs: 5 })
    const call = handler.call({ type: 'PARENT', payload: null })
    const rejection = expect(call).rejects.toBeInstanceOf(
      WorkerCallTimeoutError
    )
    await vi.advanceTimersByTimeAsync(6)
    await rejection
    expect(handler.pendingCallCount).toBe(0)

    if (request != null) {
      context.emit('message', responseTo(request, 'late'))
    }
    expect(handler.pendingCallCount).toBe(0)
    handler.close()
    vi.useRealTimers()
  })

  it('removes endpoint listeners and rejects pending calls on close', async () => {
    const context = new FakeWorkerContext()
    const handler = new HandlerBase(context)
    const call = handler.call({ type: 'PARENT', payload: null })
    expect(context.listenerCount('message')).toBe(1)

    handler.close()
    await expect(call).rejects.toThrow('closed')
    expect(context.listenerCount('message')).toBe(0)
    expect(context.listenerCount('error')).toBe(0)
  })
})
