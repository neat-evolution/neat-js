import { describe, expect, it, vi } from 'vite-plus/test'

import {
  Dispatcher,
  serializeError,
  WorkerCallAbortedError,
  WorkerCallTimeoutError,
  WorkerFailedError,
  WorkerPool,
  WorkerPostMessageError,
} from '../src/index.js'
import { FakeWorker, responseTo } from './fakes.js'

function createRuntime(worker: FakeWorker, callTimeoutMs = 100) {
  const pool = new WorkerPool({
    createWorker: () => worker,
    threadCount: 1,
    startupTimeoutMs: 100,
    shutdownTimeoutMs: 100,
  })
  const dispatcher = new Dispatcher(pool, { callTimeoutMs })
  return { pool, dispatcher }
}

describe('Dispatcher', () => {
  it('resolves parent-to-worker calls and releases the lease', async () => {
    const worker = new FakeWorker()
    worker.postHandler = (message, target) => {
      queueMicrotask(() => target.emit('message', responseTo(message, 42)))
    }
    const { pool, dispatcher } = createRuntime(worker)

    await expect(
      dispatcher.call<number>({ type: 'VALUE', payload: null })
    ).resolves.toBe(42)
    expect(dispatcher.pendingCallCount).toBe(0)
    expect(pool.getAvailableWorkers()).toHaveLength(1)
    await dispatcher.terminate()
  })

  it('preserves a remote handler error without quarantining a healthy worker', async () => {
    const worker = new FakeWorker()
    worker.postHandler = (message, target) => {
      queueMicrotask(() =>
        target.emit(
          'message',
          responseTo(message, serializeError(new TypeError('remote')), true)
        )
      )
    }
    const { pool, dispatcher } = createRuntime(worker)

    await expect(
      dispatcher.call({ type: 'FAIL', payload: null })
    ).rejects.toThrow('remote')
    expect(pool.getWorkerState(worker)).toBe('idle')
    await dispatcher.terminate()
  })

  it('owns an idle worker for the duration of a targeted call', async () => {
    const worker = new FakeWorker()
    let request: Parameters<typeof responseTo>[0] | undefined
    worker.postHandler = (message) => {
      request = message
    }
    const { pool, dispatcher } = createRuntime(worker)
    await pool.ready()

    const call = dispatcher.callOnWorker<number>(worker, {
      type: 'TARGETED',
      payload: null,
    })
    await vi.waitFor(() => expect(request).toBeDefined())
    expect(pool.getWorkerState(worker)).toBe('busy')
    expect(pool.getAvailableWorkers()).toHaveLength(0)

    if (request != null) worker.emit('message', responseTo(request, 7))
    await expect(call).resolves.toBe(7)
    expect(pool.getWorkerState(worker)).toBe('idle')
    await dispatcher.terminate()
  })

  it('does not overlap a broadcast with leased work', async () => {
    const worker = new FakeWorker()
    let request: Parameters<typeof responseTo>[0] | undefined
    worker.postHandler = (message) => {
      request = message
    }
    const { dispatcher } = createRuntime(worker)
    const active = dispatcher.call({ type: 'ACTIVE', payload: null })
    await vi.waitFor(() => expect(request).toBeDefined())

    await expect(
      dispatcher.broadcast({ type: 'BROADCAST', payload: null })
    ).rejects.toThrow('requires every worker to be idle')

    if (request != null) worker.emit('message', responseTo(request, null))
    await active
    await dispatcher.terminate()
  })

  it('rejects clone errors immediately and quarantines the worker', async () => {
    const worker = new FakeWorker()
    worker.postError = new DOMException('cannot clone', 'DataCloneError')
    const { dispatcher } = createRuntime(worker)

    await expect(
      dispatcher.call({ type: 'CLONE', payload: () => undefined })
    ).rejects.toBeInstanceOf(WorkerPostMessageError)
    await dispatcher.terminate()
  })

  it('times out, rejects all pending calls, and ignores a late response', async () => {
    vi.useFakeTimers()
    const worker = new FakeWorker()
    let request: Parameters<typeof responseTo>[0] | undefined
    worker.postHandler = (message) => {
      request = message
    }
    const { dispatcher } = createRuntime(worker, 10)
    const call = dispatcher.call({ type: 'SLOW', payload: null })
    const rejection = expect(call).rejects.toBeInstanceOf(
      WorkerCallTimeoutError
    )
    await vi.advanceTimersByTimeAsync(11)

    await rejection
    expect(dispatcher.pendingCallCount).toBe(0)
    if (request != null) worker.emit('message', responseTo(request, 'late'))
    expect(dispatcher.pendingCallCount).toBe(0)
    await dispatcher.terminate()
    vi.useRealTimers()
  })

  it('waits as long as a call takes when no limit is set', async () => {
    vi.useFakeTimers()
    const worker = new FakeWorker()
    let request: Parameters<typeof responseTo>[0] | undefined
    worker.postHandler = (message) => {
      request = message
    }
    const dispatcher = new Dispatcher(
      new WorkerPool({ createWorker: () => worker, threadCount: 1 })
    )
    const call = dispatcher.call({ type: 'SLOW', payload: null })
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)

    if (request != null) worker.emit('message', responseTo(request, 'done'))
    await expect(call).resolves.toBe('done')
    await dispatcher.terminate()
    vi.useRealTimers()
  })

  it('aborts an active call and never reuses its worker', async () => {
    const worker = new FakeWorker()
    const { pool, dispatcher } = createRuntime(worker)
    const controller = new AbortController()
    const call = dispatcher.call(
      { type: 'WAIT', payload: null },
      { signal: controller.signal }
    )
    await vi.waitFor(() => expect(worker.posted).toHaveLength(1))
    controller.abort('cancel')

    await expect(call).rejects.toBeInstanceOf(WorkerCallAbortedError)
    expect(pool.getAvailableWorkers()).toHaveLength(0)
    await dispatcher.terminate()
  })

  it('rejects pending calls when a worker dies', async () => {
    const worker = new FakeWorker()
    const { dispatcher } = createRuntime(worker)
    const call = dispatcher.call({ type: 'CRASH', payload: null })
    await Promise.resolve()
    worker.emit('exit', 1)

    await expect(call).rejects.toBeInstanceOf(WorkerFailedError)
    expect(dispatcher.pendingCallCount).toBe(0)
    await dispatcher.terminate()
  })

  it('automatically serves bidirectional RPC success and failure', async () => {
    const worker = new FakeWorker()
    const { dispatcher } = createRuntime(worker)
    dispatcher.addMessageHandler('PARENT_ADD', (message) => {
      const payload = message.payload as { a: number; b: number }
      return payload.a + payload.b
    })
    dispatcher.addMessageHandler('PARENT_FAIL', () => {
      throw new Error('parent failure')
    })

    worker.postHandler = (message, target) => {
      if (message.type === 'START') {
        queueMicrotask(() => {
          target.emit('message', {
            type: 'PARENT_ADD',
            payload: { a: 2, b: 3 },
            meta: { callId: 'nested-success' },
          })
        })
      } else if (message.type === 'RESPONSE') {
        queueMicrotask(() => {
          const original = target.posted[0]
          if (original == null) throw new Error('Missing original request')
          target.emit('message', responseTo(original, message.payload))
        })
      }
    }
    await expect(
      dispatcher.call<number>({ type: 'START', payload: null })
    ).resolves.toBe(5)

    worker.posted.length = 0
    worker.postHandler = (message, target) => {
      if (message.type === 'START_FAIL') {
        queueMicrotask(() => {
          target.emit('message', {
            type: 'PARENT_FAIL',
            payload: null,
            meta: { callId: 'nested-failure' },
          })
        })
      } else if (message.type === 'RESPONSE_ERROR') {
        expect(message.error).toBe(true)
        expect(message.payload).toMatchObject({ message: 'parent failure' })
        queueMicrotask(() => {
          const original = target.posted[0]
          if (original == null) throw new Error('Missing original request')
          target.emit('message', responseTo(original, 'handled'))
        })
      }
    }
    await expect(
      dispatcher.call<string>({ type: 'START_FAIL', payload: null })
    ).resolves.toBe('handled')
    await dispatcher.terminate()
  })
})
