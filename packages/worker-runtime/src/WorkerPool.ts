import {
  WorkerPool as BaseWorkerPool,
  WORKER_ERROR as POOL_WORKER_ERROR,
  WORKER_READY as POOL_WORKER_READY,
  WorkerFailedError,
  type WorkerLike,
  type WorkerState,
  WorkerStartupTimeoutError,
} from '@heygrady/worker-pool'
import { errorFromEvent } from './errors.ts'
import { listenToWorker } from './listenToWorker.ts'
import { isWorkerMessage } from './messages.ts'
import type { AppWorker, WorkerEventType, WorkerMessage } from './types.ts'

export const WORKER_READY = POOL_WORKER_READY
export const WORKER_ERROR = 'WORKER_ERROR'

export type { WorkerState }

export interface WorkerPoolOptions {
  /** Starts one worker, such as `() => new Worker(new URL('./x.worker.ts', import.meta.url))`. */
  createWorker: () => AppWorker
  /** How many workers to start. */
  threadCount: number
  /** How long the workers may take to report ready. 30 seconds by default. */
  startupTimeoutMs?: number
  /** How long `drain` waits for running work. 30 seconds by default. */
  shutdownTimeoutMs?: number
}

export interface AcquireOptions {
  signal?: AbortSignal
  /** Who asks. While others wait, whoever has the fewest workers gets the next free one. */
  owner?: object
}

export interface TerminateOptions {
  mode?: 'drain' | 'cancel'
  timeout?: number
  reason?: unknown
}

export type WorkerMessageListener = (
  message: WorkerMessage,
  worker: AppWorker
) => void

export type WorkerFailureListener = (
  worker: AppWorker | undefined,
  error: Error
) => void

const DEFAULT_STARTUP_TIMEOUT_MS = 30_000
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 30_000

function positiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`)
  }
  return value
}

/**
 * Wrap a raw Node `worker_threads` Worker or browser `Worker` into `@heygrady/worker-shim`'s
 * `WorkerLike` contract while preserving `neat-js`'s `WORKER_ERROR` message type and empty-event
 * browser startup diagnostic.
 */
function adaptWorker(worker: AppWorker): WorkerLike {
  // Validate eagerly that the factory returned a real worker.
  const isNode =
    worker != null &&
    typeof worker === 'object' &&
    'on' in worker &&
    typeof worker.on === 'function'
  const isWeb =
    worker != null &&
    typeof worker === 'object' &&
    'addEventListener' in worker &&
    typeof worker.addEventListener === 'function'
  if (!isNode && !isWeb) {
    throw new TypeError('createWorker must return a Worker')
  }

  let starting = true
  const listenerStops = new Map<
    WorkerEventType,
    Map<(event: unknown) => void, () => void>
  >()

  return {
    postMessage(message: unknown) {
      worker.postMessage(message)
    },
    terminate() {
      return worker.terminate() as void | Promise<void>
    },
    addEventListener(
      type: WorkerEventType,
      listener: (event: unknown) => void
    ) {
      const wrapped = (value: unknown): void => {
        if (type === 'message') {
          if (isWorkerMessage(value)) {
            if (value.type === WORKER_READY) {
              starting = false
            } else if (value.type === WORKER_ERROR) {
              listener({ ...value, type: POOL_WORKER_ERROR })
              return
            }
          }
          listener(value)
          return
        }
        if (type === 'error' && starting && errorFromEvent(value) == null) {
          listener(
            new Error(
              'its file did not load, and the browser says why only in its console'
            )
          )
          return
        }
        listener(value)
      }
      const stop = listenToWorker(worker, type, wrapped)
      let byListener = listenerStops.get(type)
      if (byListener == null) {
        byListener = new Map()
        listenerStops.set(type, byListener)
      }
      byListener.set(listener, stop)
    },
    removeEventListener(
      type: WorkerEventType,
      listener: (event: unknown) => void
    ) {
      const byListener = listenerStops.get(type)
      const stop = byListener?.get(listener)
      if (stop != null) {
        byListener?.delete(listener)
        stop()
      }
    },
  }
}

/** Owns its workers from start to stop, and lends them out one at a time. */
export class WorkerPool {
  public readonly threadCount: number
  public readonly startupTimeoutMs: number
  public readonly shutdownTimeoutMs: number

  private readonly pool: BaseWorkerPool
  private readonly rawByAdapted = new Map<WorkerLike, AppWorker>()
  private readonly adaptedByRaw = new Map<AppWorker, WorkerLike>()
  private readonly readyPromise: Promise<void>

  constructor(options: WorkerPoolOptions) {
    this.threadCount = positiveInteger(options.threadCount, 'threadCount')
    this.startupTimeoutMs =
      options.startupTimeoutMs ?? DEFAULT_STARTUP_TIMEOUT_MS
    this.shutdownTimeoutMs =
      options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS

    const createAdapted = (): WorkerLike => {
      const raw = options.createWorker()
      const adapted = adaptWorker(raw)
      this.rawByAdapted.set(adapted, raw)
      this.adaptedByRaw.set(raw, adapted)
      return adapted
    }
    createAdapted.toString = () => String(options.createWorker)

    this.pool = new BaseWorkerPool({
      createWorker: createAdapted,
      size: this.threadCount,
      startupTimeoutMs: this.startupTimeoutMs,
      shutdownTimeoutMs: this.shutdownTimeoutMs,
    })
    this.readyPromise = this.pool.ready().catch((error: unknown) => {
      if (error instanceof WorkerStartupTimeoutError) {
        throw new WorkerFailedError(
          `The workers did not report ready within ${this.startupTimeoutMs} ms. Check that the worker file sets up its handlers. ${String(options.createWorker)}`,
          error
        )
      }
      throw error
    })
    // A pool can close before anyone waits for it. That is not an unhandled error.
    this.readyPromise.catch(() => undefined)
  }

  public async ready(): Promise<void> {
    await this.readyPromise
  }

  public async acquire(options?: AcquireOptions): Promise<AppWorker> {
    const adapted = await this.pool.acquire(options)
    return this.unwrap(adapted)
  }

  public release(worker: AppWorker): void {
    this.pool.release(this.wrap(worker))
  }

  /** Reserve one known idle worker for a targeted call. */
  public reserve(worker: AppWorker): void {
    this.pool.reserve(this.wrap(worker))
  }

  public async run<T>(
    operation: (worker: AppWorker) => Promise<T> | T,
    options?: AcquireOptions
  ): Promise<T> {
    return await this.pool.run(
      (adapted) => operation(this.unwrap(adapted)),
      options
    )
  }

  public quarantine(worker: AppWorker, cause: unknown): void {
    const adapted = this.adaptedByRaw.get(worker)
    if (adapted == null) return
    this.pool.quarantine(adapted, cause)
  }

  public addFailureListener(listener: WorkerFailureListener): () => void {
    return this.pool.addFailureListener((adapted, error) => {
      listener(adapted == null ? undefined : this.unwrap(adapted), error)
    })
  }

  /** Called with what any worker sends. Call the returned function to stop. */
  public addMessageListener(listener: WorkerMessageListener): () => void {
    return this.pool.addMessageListener((message, adapted) => {
      if (!isWorkerMessage(message)) return
      listener(message, this.unwrap(adapted))
    })
  }

  public getWorkers(): AppWorker[] {
    return this.pool.getWorkers().map((adapted) => this.unwrap(adapted))
  }

  public getAvailableWorkers(): AppWorker[] {
    return this.pool
      .getAvailableWorkers()
      .map((adapted) => this.unwrap(adapted))
  }

  public getWorkerState(worker: AppWorker): WorkerState | undefined {
    const adapted = this.adaptedByRaw.get(worker)
    if (adapted == null) return undefined
    return this.pool.getWorkerState(adapted)
  }

  public get pendingAcquisitions(): number {
    return this.pool.pendingAcquisitions
  }

  public async terminate(options?: TerminateOptions): Promise<void> {
    await this.pool.terminate(options)
  }

  private wrap(worker: AppWorker): WorkerLike {
    const adapted = this.adaptedByRaw.get(worker)
    if (adapted == null) {
      throw new WorkerFailedError('Worker is not owned by pool')
    }
    return adapted
  }

  private unwrap(adapted: WorkerLike): AppWorker {
    const raw = this.rawByAdapted.get(adapted)
    if (raw == null) {
      throw new WorkerFailedError('Worker is not owned by pool')
    }
    return raw
  }
}
