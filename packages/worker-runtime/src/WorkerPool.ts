import {
  errorFromEvent,
  WorkerCallAbortedError,
  WorkerClosedError,
  WorkerFailedError,
  WorkerQueueFullError,
} from './errors.js'
import type { RuntimeListener, RuntimeWorker, WorkerOptions } from './types.js'

export const WORKER_READY = '__WORKER_READY__'
export const WORKER_ERROR = 'WORKER_ERROR'

export type WorkerState =
  | 'starting'
  | 'idle'
  | 'busy'
  | 'failed'
  | 'closing'
  | 'closed'

export interface WorkerPoolOptions {
  threadCount: number
  /** Maximum number of callers waiting for a worker. */
  taskCount: number
  workerScriptUrl: URL | string
  workerOptions?: WorkerOptions
  startupTimeoutMs?: number
  shutdownTimeoutMs?: number
  /** Primarily useful for embedding a platform transport or deterministic tests. */
  workerFactory?: (
    scriptURL: URL | string,
    options: WorkerOptions
  ) => RuntimeWorker
}

export interface AcquireOptions {
  signal?: AbortSignal
}

export interface TerminateOptions {
  mode?: 'drain' | 'cancel'
  timeout?: number
  reason?: unknown
}

interface WorkerRecord {
  worker: RuntimeWorker
  state: WorkerState
  readyPromise: Promise<void>
  resolveReady: () => void
  rejectReady: (error: unknown) => void
  listeners: Array<{
    type: 'message' | 'error' | 'messageerror' | 'exit'
    listener: RuntimeListener
  }>
}

interface Waiter {
  resolve: (worker: RuntimeWorker) => void
  reject: (error: unknown) => void
  signal: AbortSignal | undefined
  abortHandler: (() => void) | undefined
}

export type WorkerFailureListener = (
  worker: RuntimeWorker | undefined,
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

function positiveTimeout(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number`)
  }
  return value
}

export abstract class WorkerPoolBase {
  public readonly threadCount: number
  public readonly taskCount: number
  public readonly startupTimeoutMs: number
  public readonly shutdownTimeoutMs: number

  private readonly records: WorkerRecord[] = []
  private readonly recordByWorker = new Map<RuntimeWorker, WorkerRecord>()
  private readonly idleWorkers: RuntimeWorker[] = []
  private readonly waiters: Waiter[] = []
  private readonly failureListeners = new Set<WorkerFailureListener>()
  private readonly readyPromise: Promise<void>

  private runtimeState:
    | 'starting'
    | 'running'
    | 'draining'
    | 'closing'
    | 'closed' = 'starting'
  private failure: Error | undefined
  private terminatePromise: Promise<void> | undefined
  private terminateAllPromise: Promise<void> | undefined
  private resolveDrained: (() => void) | undefined

  protected constructor(
    options: WorkerPoolOptions,
    defaultWorkerFactory: (
      scriptURL: URL | string,
      workerOptions: WorkerOptions
    ) => RuntimeWorker
  ) {
    this.threadCount = positiveInteger(options.threadCount, 'threadCount')
    this.taskCount = positiveInteger(options.taskCount, 'taskCount')
    this.startupTimeoutMs = positiveTimeout(
      options.startupTimeoutMs ?? DEFAULT_STARTUP_TIMEOUT_MS,
      'startupTimeoutMs'
    )
    this.shutdownTimeoutMs = positiveTimeout(
      options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS,
      'shutdownTimeoutMs'
    )

    const workerFactory = options.workerFactory ?? defaultWorkerFactory
    this.readyPromise = this.initialize(
      options.workerScriptUrl,
      options.workerOptions ?? {},
      workerFactory
    )
  }

  public async ready(): Promise<void> {
    await this.readyPromise
  }

  public async acquire(options?: AcquireOptions): Promise<RuntimeWorker> {
    await this.awaitReady(options?.signal)
    this.throwIfUnavailable()

    const worker = this.idleWorkers.pop()
    if (worker != null) {
      const record = this.getRecord(worker)
      record.state = 'busy'
      return worker
    }

    if (this.waiters.length >= this.taskCount) {
      throw new WorkerQueueFullError(this.taskCount)
    }
    const signal = options?.signal
    if (signal?.aborted === true) {
      throw new WorkerCallAbortedError(signal.reason)
    }

    return await new Promise<RuntimeWorker>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        signal,
        abortHandler: undefined,
      }
      if (signal != null) {
        waiter.abortHandler = () => {
          const index = this.waiters.indexOf(waiter)
          if (index >= 0) this.waiters.splice(index, 1)
          this.cleanupWaiter(waiter)
          reject(new WorkerCallAbortedError(signal.reason))
          this.checkDrained()
        }
        signal.addEventListener('abort', waiter.abortHandler, { once: true })
      }
      this.waiters.push(waiter)
    })
  }

  public release(worker: RuntimeWorker): void {
    const record = this.getRecord(worker)
    if (record.state === 'closing' || record.state === 'closed') return
    if (record.state !== 'busy') {
      throw new WorkerFailedError(
        `Cannot release worker in ${record.state} state`
      )
    }
    if (this.failure != null) {
      record.state = 'failed'
      this.checkDrained()
      return
    }

    const waiter = this.waiters.shift()
    if (waiter != null) {
      this.cleanupWaiter(waiter)
      record.state = 'busy'
      waiter.resolve(worker)
    } else if (
      this.runtimeState === 'running' ||
      this.runtimeState === 'draining'
    ) {
      record.state = 'idle'
      this.idleWorkers.push(worker)
    } else {
      record.state = 'closing'
    }
    this.checkDrained()
  }

  /** Reserve one known idle worker for a targeted call. */
  public reserve(worker: RuntimeWorker): void {
    this.throwIfUnavailable()
    const record = this.getRecord(worker)
    if (record.state !== 'idle') {
      throw new WorkerFailedError(
        `Cannot reserve worker in ${record.state} state`
      )
    }
    this.removeIdle(worker)
    record.state = 'busy'
  }

  public async run<T>(
    operation: (worker: RuntimeWorker) => Promise<T> | T,
    options?: AcquireOptions
  ): Promise<T> {
    const worker = await this.acquire(options)
    try {
      return await operation(worker)
    } finally {
      if (this.getWorkerState(worker) === 'busy') this.release(worker)
    }
  }

  public quarantine(worker: RuntimeWorker, cause: unknown): void {
    const record = this.recordByWorker.get(worker)
    if (record == null || record.state === 'closed') return
    const error =
      cause instanceof WorkerFailedError
        ? cause
        : new WorkerFailedError('Worker was quarantined', cause)
    record.state = 'failed'
    this.removeIdle(worker)
    this.failRuntime(worker, error)
    void this.terminate({ mode: 'cancel', reason: error }).catch(
      () => undefined
    )
  }

  public addFailureListener(listener: WorkerFailureListener): () => void {
    this.failureListeners.add(listener)
    return () => this.failureListeners.delete(listener)
  }

  public getWorkers(): RuntimeWorker[] {
    return this.records.map(({ worker }) => worker)
  }

  public getAvailableWorkers(): RuntimeWorker[] {
    return [...this.idleWorkers]
  }

  public getWorkerState(worker: RuntimeWorker): WorkerState | undefined {
    return this.recordByWorker.get(worker)?.state
  }

  public get pendingAcquisitions(): number {
    return this.waiters.length
  }

  public async terminate(options?: TerminateOptions): Promise<void> {
    this.terminatePromise ??= this.terminateInternal(options)
    await this.terminatePromise
  }

  private async initialize(
    scriptURL: URL | string,
    workerOptions: WorkerOptions,
    workerFactory: (
      scriptURL: URL | string,
      workerOptions: WorkerOptions
    ) => RuntimeWorker
  ): Promise<void> {
    try {
      for (let index = 0; index < this.threadCount; index++) {
        const worker = workerFactory(scriptURL, workerOptions)
        this.addWorker(worker, index)
      }
      await this.withTimeout(
        Promise.all(this.records.map(({ readyPromise }) => readyPromise)).then(
          () => undefined
        ),
        this.startupTimeoutMs,
        () =>
          new WorkerFailedError(
            `Worker pool startup timed out after ${this.startupTimeoutMs}ms`
          )
      )
      this.throwIfUnavailable()
      this.runtimeState = 'running'
    } catch (cause) {
      const error =
        cause instanceof Error
          ? cause
          : new WorkerFailedError('Worker pool failed to start', cause)
      this.failRuntime(undefined, error)
      await this.terminateAll()
      throw error
    }
  }

  private addWorker(worker: RuntimeWorker, index: number): void {
    let resolveReady: () => void = () => undefined
    let rejectReady: (error: unknown) => void = () => undefined
    const readyPromise = new Promise<void>((resolve, reject) => {
      resolveReady = resolve
      rejectReady = reject
    })
    const record: WorkerRecord = {
      worker,
      state: 'starting',
      readyPromise,
      resolveReady,
      rejectReady,
      listeners: [],
    }
    this.records.push(record)
    this.recordByWorker.set(worker, record)

    const onMessage: RuntimeListener = (event) => {
      const message = this.eventData(event)
      if (
        message == null ||
        typeof message !== 'object' ||
        !('type' in message)
      ) {
        return
      }
      if (message.type === WORKER_READY && record.state === 'starting') {
        record.state = 'idle'
        this.idleWorkers.push(worker)
        record.resolveReady()
      } else if (message.type === WORKER_ERROR) {
        const payload = 'payload' in message ? message.payload : undefined
        this.quarantine(
          worker,
          new WorkerFailedError(`Worker ${index} reported an error`, payload)
        )
      }
    }
    const onError: RuntimeListener = (event) => {
      this.quarantine(
        worker,
        new WorkerFailedError(
          `Worker ${index} encountered a fatal error`,
          errorFromEvent(event, 'Unknown worker error')
        )
      )
    }
    const onMessageError: RuntimeListener = (event) => {
      this.quarantine(
        worker,
        new WorkerFailedError(
          `Worker ${index} encountered a message error`,
          errorFromEvent(event, 'Unknown worker message error')
        )
      )
    }
    const onExit: RuntimeListener = (code) => {
      if (record.state === 'closing' || record.state === 'closed') return
      this.quarantine(
        worker,
        new WorkerFailedError(
          `Worker ${index} exited unexpectedly (${String(code)})`
        )
      )
    }

    this.listen(record, 'message', onMessage)
    this.listen(record, 'error', onError)
    this.listen(record, 'messageerror', onMessageError)
    this.listen(record, 'exit', onExit)
  }

  private listen(
    record: WorkerRecord,
    type: 'message' | 'error' | 'messageerror' | 'exit',
    listener: RuntimeListener
  ): void {
    record.listeners.push({ type, listener })
    record.worker.addEventListener(type, listener)
  }

  private async awaitReady(signal?: AbortSignal): Promise<void> {
    if (signal == null) {
      await this.readyPromise
      return
    }
    if (signal.aborted) throw new WorkerCallAbortedError(signal.reason)
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(new WorkerCallAbortedError(signal.reason))
      signal.addEventListener('abort', onAbort, { once: true })
      void this.readyPromise.then(resolve, reject).finally(() => {
        signal.removeEventListener('abort', onAbort)
      })
    })
  }

  private throwIfUnavailable(): void {
    if (this.failure != null) throw this.failure
    if (this.runtimeState !== 'starting' && this.runtimeState !== 'running') {
      throw new WorkerClosedError(
        `Worker runtime does not accept work while ${this.runtimeState}`
      )
    }
  }

  private getRecord(worker: RuntimeWorker): WorkerRecord {
    const record = this.recordByWorker.get(worker)
    if (record == null)
      throw new WorkerFailedError('Worker is not owned by pool')
    return record
  }

  private failRuntime(worker: RuntimeWorker | undefined, error: Error): void {
    if (this.failure != null) return
    this.failure = error
    for (const record of this.records) {
      if (record.state === 'starting') {
        record.state = 'failed'
        record.rejectReady(error)
      }
    }
    this.rejectWaiters(error)
    this.notifyFailure(worker, error)
  }

  private notifyFailure(worker: RuntimeWorker | undefined, error: Error): void {
    for (const listener of this.failureListeners) listener(worker, error)
  }

  private rejectWaiters(error: Error): void {
    for (const waiter of this.waiters.splice(0)) {
      this.cleanupWaiter(waiter)
      waiter.reject(error)
    }
    this.checkDrained()
  }

  private cleanupWaiter(waiter: Waiter): void {
    if (waiter.signal != null && waiter.abortHandler != null) {
      waiter.signal.removeEventListener('abort', waiter.abortHandler)
    }
  }

  private removeIdle(worker: RuntimeWorker): void {
    const index = this.idleWorkers.indexOf(worker)
    if (index >= 0) this.idleWorkers.splice(index, 1)
  }

  private async terminateInternal(options?: TerminateOptions): Promise<void> {
    const mode = options?.mode ?? 'cancel'
    const timeout = positiveTimeout(
      options?.timeout ?? this.shutdownTimeoutMs,
      'timeout'
    )
    const closeError = new WorkerClosedError(
      options?.reason == null
        ? `Worker runtime ${mode} shutdown`
        : `Worker runtime ${mode} shutdown: ${String(options.reason)}`
    )

    if (mode === 'drain' && this.failure == null) {
      this.runtimeState = 'draining'
      this.checkDrained()
      const drained = new Promise<void>((resolve) => {
        this.resolveDrained = resolve
        this.checkDrained()
      })
      try {
        await this.withTimeout(drained, timeout, () => closeError)
      } catch {
        this.rejectWaiters(closeError)
        this.notifyFailure(undefined, closeError)
      }
    } else {
      this.runtimeState = 'closing'
      this.rejectWaiters(closeError)
      this.notifyFailure(undefined, closeError)
    }

    this.runtimeState = 'closing'
    for (const record of this.records) {
      if (record.state === 'starting') record.rejectReady(closeError)
    }
    await this.terminateAll()
    this.runtimeState = 'closed'
  }

  private checkDrained(): void {
    if (this.runtimeState !== 'draining') return
    const hasBusyWorker = this.records.some(({ state }) => state === 'busy')
    if (!hasBusyWorker && this.waiters.length === 0) {
      this.resolveDrained?.()
      this.resolveDrained = undefined
    }
  }

  private async terminateAll(): Promise<void> {
    this.terminateAllPromise ??= this.terminateEveryWorker()
    await this.terminateAllPromise
  }

  private async terminateEveryWorker(): Promise<void> {
    await Promise.allSettled(
      this.records.map(async (record) => {
        if (record.state === 'closed') return
        record.state = 'closing'
        try {
          await record.worker.terminate()
        } finally {
          for (const { type, listener } of record.listeners) {
            record.worker.removeEventListener(type, listener)
          }
          record.listeners.length = 0
          record.state = 'closed'
        }
      })
    )
    this.idleWorkers.length = 0
  }

  private eventData(event: unknown): unknown {
    return event != null && typeof event === 'object' && 'data' in event
      ? (event as { data: unknown }).data
      : event
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    timeout: number,
    createError: () => Error
  ): Promise<T> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutId = setTimeout(() => reject(createError()), timeout)
    })
    try {
      return await Promise.race([promise, timeoutPromise])
    } finally {
      if (timeoutId != null) clearTimeout(timeoutId)
    }
  }
}
