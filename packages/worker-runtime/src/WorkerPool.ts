import {
  deserializeError,
  errorFromEvent,
  WorkerCallAbortedError,
  WorkerClosedError,
  WorkerFailedError,
} from './errors.ts'
import { listenToWorker } from './listenToWorker.ts'
import { isWorkerMessage } from './messages.ts'
import type { AppWorker, WorkerMessage } from './types.ts'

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

interface WorkerRecord {
  worker: AppWorker
  state: WorkerState
  readyPromise: Promise<void>
  resolveReady: () => void
  rejectReady: (error: unknown) => void
  stopListening: Array<() => void>
  /** Who has it while it is busy. */
  owner: object | undefined
}

interface Waiter {
  owner: object | undefined
  resolve: (worker: AppWorker) => void
  reject: (error: unknown) => void
  signal: AbortSignal | undefined
  abortHandler: (() => void) | undefined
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

function positiveTimeout(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number`)
  }
  return value
}

function describeReason(reason: unknown): string {
  return reason instanceof Error ? reason.message : JSON.stringify(reason)
}

/** Owns its workers from start to stop, and lends them out one at a time. */
export class WorkerPool {
  public readonly threadCount: number
  public readonly startupTimeoutMs: number
  public readonly shutdownTimeoutMs: number

  private readonly createWorker: () => AppWorker
  private readonly records: WorkerRecord[] = []
  private readonly recordByWorker = new Map<AppWorker, WorkerRecord>()
  private readonly idleWorkers: AppWorker[] = []
  private readonly waiters: Waiter[] = []
  private readonly failureListeners = new Set<WorkerFailureListener>()
  private readonly messageListeners = new Set<WorkerMessageListener>()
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

  constructor(options: WorkerPoolOptions) {
    this.threadCount = positiveInteger(options.threadCount, 'threadCount')
    this.startupTimeoutMs = positiveTimeout(
      options.startupTimeoutMs ?? DEFAULT_STARTUP_TIMEOUT_MS,
      'startupTimeoutMs'
    )
    this.shutdownTimeoutMs = positiveTimeout(
      options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS,
      'shutdownTimeoutMs'
    )
    this.createWorker = options.createWorker
    this.readyPromise = this.initialize()
    // A pool can close before anyone waits for it. That is not an unhandled error.
    this.readyPromise.catch(() => undefined)
  }

  public async ready(): Promise<void> {
    await this.readyPromise
  }

  public async acquire(options?: AcquireOptions): Promise<AppWorker> {
    await this.awaitReady(options?.signal)
    this.throwIfUnavailable()

    const worker = this.idleWorkers.pop()
    if (worker != null) {
      const record = this.getRecord(worker)
      record.state = 'busy'
      record.owner = options?.owner
      return worker
    }

    const signal = options?.signal
    if (signal?.aborted === true) {
      throw new WorkerCallAbortedError(signal.reason)
    }

    return await new Promise<AppWorker>((resolve, reject) => {
      const waiter: Waiter = {
        owner: options?.owner,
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

  public release(worker: AppWorker): void {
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

    record.state = 'idle'
    const waiter = this.takeWaiter()
    if (waiter != null) {
      this.cleanupWaiter(waiter)
      record.state = 'busy'
      record.owner = waiter.owner
      waiter.resolve(worker)
    } else if (
      this.runtimeState === 'running' ||
      this.runtimeState === 'draining'
    ) {
      this.idleWorkers.push(worker)
    } else {
      record.state = 'closing'
    }
    this.checkDrained()
  }

  /**
   * The first waiter of the owner that has the fewest workers. First come, first served would let the
   * owner with the slowest work set the pace for all of them.
   */
  private takeWaiter(): Waiter | undefined {
    const held = new Map<object | undefined, number>()
    for (const { state, owner } of this.records) {
      if (state === 'busy') held.set(owner, (held.get(owner) ?? 0) + 1)
    }
    let next: Waiter | undefined
    for (const waiter of this.waiters) {
      const fewest = next == null ? Infinity : (held.get(next.owner) ?? 0)
      if ((held.get(waiter.owner) ?? 0) < fewest) next = waiter
    }
    if (next != null) this.waiters.splice(this.waiters.indexOf(next), 1)
    return next
  }

  /** Reserve one known idle worker for a targeted call. */
  public reserve(worker: AppWorker): void {
    this.throwIfUnavailable()
    const record = this.getRecord(worker)
    if (record.state !== 'idle') {
      throw new WorkerFailedError(
        `Cannot reserve worker in ${record.state} state`
      )
    }
    this.removeIdle(worker)
    record.state = 'busy'
    record.owner = undefined
  }

  public async run<T>(
    operation: (worker: AppWorker) => Promise<T> | T,
    options?: AcquireOptions
  ): Promise<T> {
    const worker = await this.acquire(options)
    try {
      return await operation(worker)
    } finally {
      if (this.getWorkerState(worker) === 'busy') this.release(worker)
    }
  }

  public quarantine(worker: AppWorker, cause: unknown): void {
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

  /** Called with what any worker sends. Call the returned function to stop. */
  public addMessageListener(listener: WorkerMessageListener): () => void {
    this.messageListeners.add(listener)
    return () => this.messageListeners.delete(listener)
  }

  public getWorkers(): AppWorker[] {
    return this.records.map(({ worker }) => worker)
  }

  public getAvailableWorkers(): AppWorker[] {
    return [...this.idleWorkers]
  }

  public getWorkerState(worker: AppWorker): WorkerState | undefined {
    return this.recordByWorker.get(worker)?.state
  }

  public get pendingAcquisitions(): number {
    return this.waiters.length
  }

  public async terminate(options?: TerminateOptions): Promise<void> {
    this.terminatePromise ??= this.terminateInternal(options)
    await this.terminatePromise
  }

  private async initialize(): Promise<void> {
    try {
      for (let index = 0; index < this.threadCount; index++) {
        this.addWorker(this.createWorker(), index)
      }
      await this.withTimeout(
        Promise.all(this.records.map(({ readyPromise }) => readyPromise)).then(
          () => undefined
        ),
        this.startupTimeoutMs,
        () =>
          new WorkerFailedError(
            `The workers did not report ready within ${this.startupTimeoutMs} ms. Check that the worker file sets up its handlers. ${this.workerOrigin()}`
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

  private addWorker(worker: AppWorker, index: number): void {
    let resolveReady: () => void = () => undefined
    let rejectReady: (error: unknown) => void = () => undefined
    const readyPromise = new Promise<void>((resolve, reject) => {
      resolveReady = resolve
      rejectReady = reject
    })
    // It can fail before `initialize` waits for it.
    readyPromise.catch(() => undefined)
    const record: WorkerRecord = {
      worker,
      state: 'starting',
      readyPromise,
      resolveReady,
      rejectReady,
      stopListening: [],
      owner: undefined,
    }
    this.records.push(record)
    this.recordByWorker.set(worker, record)

    const fail = (error: Error | undefined): void => {
      const message =
        record.state === 'starting'
          ? `Worker ${index} could not start: ${error?.message ?? 'its file did not load, and the browser says why only in its console'}. ${this.workerOrigin()}`
          : `Worker ${index} failed: ${error?.message ?? 'no reason was given'}`
      this.quarantine(worker, new WorkerFailedError(message, error))
    }
    record.stopListening.push(
      listenToWorker(worker, 'message', (message) => {
        if (!isWorkerMessage(message)) return
        if (message.type === WORKER_READY && record.state === 'starting') {
          record.state = 'idle'
          this.idleWorkers.push(worker)
          record.resolveReady()
        } else if (message.type === WORKER_ERROR) {
          fail(deserializeError(message.payload))
        } else {
          for (const listener of this.messageListeners) {
            listener(message, worker)
          }
        }
      }),
      listenToWorker(worker, 'error', (event) => fail(errorFromEvent(event))),
      listenToWorker(worker, 'messageerror', () =>
        fail(new Error('a message could not be read'))
      ),
      listenToWorker(worker, 'exit', (code) => {
        if (record.state === 'closing' || record.state === 'closed') return
        fail(new Error(`it exited with code ${String(code)}`))
      })
    )
  }

  /** The app's own code that starts a worker. It names the file, which browsers do not. */
  private workerOrigin(): string {
    const source = String(this.createWorker).replaceAll(/\s+/g, ' ')
    return `It was made by: ${source.length > 300 ? `${source.slice(0, 300)}…` : source}`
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

  private getRecord(worker: AppWorker): WorkerRecord {
    const record = this.recordByWorker.get(worker)
    if (record == null)
      throw new WorkerFailedError('Worker is not owned by pool')
    return record
  }

  private failRuntime(worker: AppWorker | undefined, error: Error): void {
    if (this.failure != null) return
    this.failure = error
    for (const record of this.records) {
      if (record.state === 'starting') record.state = 'failed'
      // Does nothing to a worker that was ready.
      record.rejectReady(error)
    }
    this.rejectWaiters(error)
    this.notifyFailure(worker, error)
  }

  private notifyFailure(worker: AppWorker | undefined, error: Error): void {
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

  private removeIdle(worker: AppWorker): void {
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
        : `Worker runtime ${mode} shutdown: ${describeReason(options.reason)}`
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
          for (const stop of record.stopListening.splice(0)) stop()
          record.state = 'closed'
        }
      })
    )
    this.idleWorkers.length = 0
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
