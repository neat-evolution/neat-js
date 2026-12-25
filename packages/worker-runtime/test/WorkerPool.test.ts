import { describe, expect, it, vi } from 'vite-plus/test'

import {
  WorkerCallAbortedError,
  WorkerClosedError,
  WorkerFailedError,
  WorkerPool,
  WorkerQueueFullError,
} from '../src/index.js'
import { FakeWorker } from './fakes.js'

function createPool(
  workers: FakeWorker[],
  options?: Partial<ConstructorParameters<typeof WorkerPool>[0]>
) {
  return new WorkerPool({
    threadCount: workers.length,
    taskCount: 4,
    workerScriptUrl: 'fake.js',
    startupTimeoutMs: 100,
    shutdownTimeoutMs: 100,
    workerFactory: () => {
      const worker = workers.shift()
      if (worker == null) throw new Error('Missing fake worker')
      return worker
    },
    ...options,
  })
}

describe('WorkerPool', () => {
  it('rejects unusable concurrency and queue limits', () => {
    expect(
      () =>
        new WorkerPool({
          threadCount: 0,
          taskCount: 1,
          workerScriptUrl: 'fake.js',
        })
    ).toThrow('threadCount must be a positive integer')
    expect(
      () =>
        new WorkerPool({
          threadCount: 1,
          taskCount: 0,
          workerScriptUrl: 'fake.js',
        })
    ).toThrow('taskCount must be a positive integer')
  })

  it('keeps busy workers in the authoritative set', async () => {
    const workers = [new FakeWorker(), new FakeWorker()]
    const owned = [...workers]
    const pool = createPool(workers)
    await pool.ready()

    const leased = await pool.acquire()
    expect(pool.getWorkers()).toEqual(owned)
    expect(pool.getAvailableWorkers()).toHaveLength(1)
    expect(pool.getWorkerState(leased)).toBe('busy')

    pool.release(leased)
    expect(pool.getAvailableWorkers()).toHaveLength(2)
    await pool.terminate()
  })

  it('serves queued acquisitions FIFO and enforces capacity', async () => {
    const worker = new FakeWorker()
    const pool = createPool([worker], { taskCount: 2 })
    const leased = await pool.acquire()
    const order: number[] = []
    const first = pool.acquire().then((value) => {
      order.push(1)
      return value
    })
    const second = pool.acquire().then((value) => {
      order.push(2)
      return value
    })
    await expect(pool.acquire()).rejects.toBeInstanceOf(WorkerQueueFullError)

    pool.release(leased)
    const firstWorker = await first
    expect(order).toEqual([1])
    pool.release(firstWorker)
    const secondWorker = await second
    expect(order).toEqual([1, 2])
    pool.release(secondWorker)
    await pool.terminate()
  })

  it('removes a queued acquisition when its signal aborts', async () => {
    const pool = createPool([new FakeWorker()])
    const leased = await pool.acquire()
    const controller = new AbortController()
    const queued = pool.acquire({ signal: controller.signal })
    controller.abort('stop')

    await expect(queued).rejects.toBeInstanceOf(WorkerCallAbortedError)
    expect(pool.pendingAcquisitions).toBe(0)
    pool.release(leased)
    await pool.terminate()
  })

  it('rejects queued work and terminates every worker after fatal failure', async () => {
    const first = new FakeWorker()
    const second = new FakeWorker()
    const pool = createPool([first, second])
    await pool.ready()
    const leasedFirst = await pool.acquire()
    await pool.acquire()
    const queued = pool.acquire()

    ;(leasedFirst as FakeWorker).emit('error', new Error('crash'))

    await expect(queued).rejects.toBeInstanceOf(WorkerFailedError)
    await pool.terminate()
    expect(first.terminateCount).toBe(1)
    expect(second.terminateCount).toBe(1)
  })

  it('drains already admitted work before terminating', async () => {
    const worker = new FakeWorker()
    const pool = createPool([worker])
    const first = await pool.acquire()
    const secondPromise = pool.acquire()
    await vi.waitFor(() => expect(pool.pendingAcquisitions).toBe(1))
    const terminating = pool.terminate({ mode: 'drain' })

    await expect(pool.acquire()).rejects.toBeInstanceOf(WorkerClosedError)
    pool.release(first)
    const second = await secondPromise
    expect(worker.terminateCount).toBe(0)
    pool.release(second)
    await terminating
    expect(worker.terminateCount).toBe(1)
  })

  it('cancels busy shutdown, terminates all workers, and is idempotent', async () => {
    const first = new FakeWorker()
    const second = new FakeWorker()
    const pool = createPool([first, second])
    await pool.ready()
    await pool.acquire()

    await Promise.all([pool.terminate(), pool.terminate()])
    expect(first.terminateCount).toBe(1)
    expect(second.terminateCount).toBe(1)
    expect(
      pool.getWorkers().map((worker) => pool.getWorkerState(worker))
    ).toEqual(['closed', 'closed'])
  })

  it('closes ownership records even when platform termination rejects', async () => {
    const worker = new FakeWorker()
    worker.terminateError = new Error('platform termination failed')
    const pool = createPool([worker])
    await pool.ready()

    await pool.terminate()
    expect(pool.getWorkerState(worker)).toBe('closed')
    expect(worker.listenerCount('message')).toBe(0)
  })

  it('bounds startup and terminates workers that never become ready', async () => {
    const worker = new FakeWorker({ ready: false })
    const pool = createPool([worker], { startupTimeoutMs: 5 })

    await expect(pool.ready()).rejects.toThrow('startup timed out')
    expect(worker.terminateCount).toBe(1)
  })

  it('rejects worker-reported startup errors and terminates once', async () => {
    const worker = new FakeWorker({ ready: false })
    const pool = createPool([worker])
    queueMicrotask(() => {
      worker.emit('message', {
        type: 'WORKER_ERROR',
        payload: { message: 'initialization failed' },
        error: true,
      })
    })

    await expect(pool.ready()).rejects.toBeInstanceOf(WorkerFailedError)
    await pool.terminate()
    expect(worker.terminateCount).toBe(1)
  })

  it('falls back from drain to cancellation at the shutdown deadline', async () => {
    const worker = new FakeWorker()
    const pool = createPool([worker], { shutdownTimeoutMs: 5 })
    await pool.acquire()

    await pool.terminate({ mode: 'drain' })
    expect(worker.terminateCount).toBe(1)
  })
})
