import { describe, expect, it, vi } from 'vite-plus/test'

import {
  WORKER_READY,
  WorkerCallAbortedError,
  WorkerClosedError,
  WorkerFailedError,
  WorkerPool,
} from '../src/node.ts'
import { FakeWorker } from './fakes.ts'

function createPool(
  workers: FakeWorker[],
  options?: Partial<ConstructorParameters<typeof WorkerPool>[0]>
) {
  return new WorkerPool({
    threadCount: workers.length,
    startupTimeoutMs: 100,
    shutdownTimeoutMs: 100,
    createWorker: () => {
      const worker = workers.shift()
      if (worker == null) throw new Error('Missing fake worker')
      return worker
    },
    ...options,
  })
}

/** Has the events of a worker in a browser. */
class FakeWebWorker extends EventTarget {
  terminated = false
  postMessage(): void {}
  terminate(): void {
    this.terminated = true
  }
}

describe('WorkerPool', () => {
  it('rejects an unusable number of workers', () => {
    expect(
      () =>
        new WorkerPool({
          createWorker: () => new FakeWorker(),
          threadCount: 0,
        })
    ).toThrow('threadCount must be a positive integer')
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

  it('serves queued acquisitions in order', async () => {
    const worker = new FakeWorker()
    const pool = createPool([worker])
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

    pool.release(leased)
    const firstWorker = await first
    expect(order).toEqual([1])
    pool.release(firstWorker)
    const secondWorker = await second
    expect(order).toEqual([1, 2])
    pool.release(secondWorker)
    await pool.terminate()
  })

  it('gives a free worker to the owner that has the fewest', async () => {
    const pool = createPool([
      new FakeWorker(),
      new FakeWorker(),
      new FakeWorker(),
    ])
    const [slow, quick] = [{ name: 'slow' }, { name: 'quick' }]
    const order: string[] = []
    const acquire = async (owner: { name: string }) => {
      const worker = await pool.acquire({ owner })
      order.push(owner.name)
      return worker
    }
    // The slow one was first and has all workers, and more of its work is first in the queue.
    const [first, second, third] = await Promise.all([
      acquire(slow),
      acquire(slow),
      acquire(slow),
    ])
    const waiting = [slow, slow, slow, quick, quick, quick].map(acquire)
    await vi.waitFor(() => expect(pool.pendingAcquisitions).toBe(6))
    order.length = 0

    pool.release(first) // slow has 2, quick 0
    pool.release(second) // slow has 1, quick 1: slow came first
    await vi.waitFor(() => expect(order).toEqual(['quick', 'slow']))
    pool.release(third) // slow has 1, quick 1
    await vi.waitFor(() => expect(order).toEqual(['quick', 'slow', 'slow']))
    pool.release(second) // slow has 1, quick 1
    await vi.waitFor(() => expect(order).toHaveLength(4))
    pool.release(first) // slow has 2, quick 0
    await vi.waitFor(() =>
      expect(order).toEqual(['quick', 'slow', 'slow', 'slow', 'quick'])
    )
    await pool.terminate()
    await Promise.allSettled(waiting)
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

    await expect(pool.ready()).rejects.toThrow(
      'did not report ready within 5 ms'
    )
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

    await expect(pool.ready()).rejects.toThrow('initialization failed')
    await pool.terminate()
    expect(worker.terminateCount).toBe(1)
  })

  it('names the file and the cause when a worker cannot start', async () => {
    const worker = new FakeWorker({ ready: false })
    const pool = new WorkerPool({
      createWorker: () => {
        new URL('./train.worker.ts', import.meta.url)
        return worker
      },
      threadCount: 1,
    })
    const cause = new SyntaxError('Unexpected token')
    worker.emit('error', cause)

    const error: unknown = await pool.ready().catch((reason) => reason)
    expect(error).toBeInstanceOf(WorkerFailedError)
    expect(error).toMatchObject({
      message: expect.stringMatching(/Unexpected token.*train\.worker\.ts/),
      cause,
    })
  })

  it('reports what createWorker throws', async () => {
    const pool = new WorkerPool({
      createWorker: () => {
        throw new RangeError('no more workers')
      },
      threadCount: 1,
    })
    await expect(pool.ready()).rejects.toThrow('no more workers')
  })

  it('explains that createWorker returned something else', async () => {
    const pool = new WorkerPool({
      createWorker: () => ({ postMessage: () => {}, terminate: () => {} }),
      threadCount: 1,
    })
    await expect(pool.ready()).rejects.toThrow(
      'createWorker must return a Worker'
    )
  })

  it('uses a browser worker as it is', async () => {
    const worker = new FakeWebWorker()
    const pool = new WorkerPool({ createWorker: () => worker, threadCount: 1 })
    worker.dispatchEvent(
      new MessageEvent('message', { data: { type: WORKER_READY } })
    )
    await pool.ready()
    expect(pool.getWorkers()).toEqual([worker])
    await pool.terminate()
    expect(worker.terminated).toBe(true)
  })

  it('says that a browser gives no reason when a file does not load', async () => {
    const worker = new FakeWebWorker()
    const pool = new WorkerPool({ createWorker: () => worker, threadCount: 1 })
    worker.dispatchEvent(new Event('error'))
    await expect(pool.ready()).rejects.toThrow('its file did not load')
  })

  it('falls back from drain to cancellation at the shutdown deadline', async () => {
    const worker = new FakeWorker()
    const pool = createPool([worker], { shutdownTimeoutMs: 5 })
    await pool.acquire()

    await pool.terminate({ mode: 'drain' })
    expect(worker.terminateCount).toBe(1)
  })
})
