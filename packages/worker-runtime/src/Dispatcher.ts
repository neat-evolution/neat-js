import { CallManager } from './CallManager.js'
import {
  serializeError,
  WorkerCallAbortedError,
  WorkerCallTimeoutError,
  WorkerClosedError,
  WorkerFailedError,
  WorkerPostMessageError,
  WorkerProtocolError,
} from './errors.js'
import { isWorkerMessage } from './messages.js'
import type {
  BroadcastOptions,
  CallOptions,
  DispatcherContext,
  DispatcherHandlerFn,
  MessageCreator,
  RuntimeListener,
  RuntimeWorker,
  Transferable,
  WorkerMessage,
} from './types.js'
import type { WorkerPoolBase } from './WorkerPool.js'

export interface DispatcherOptions {
  callTimeoutMs?: number
  onUnhandledError?: (error: unknown) => void
}

interface WorkerBinding {
  worker: RuntimeWorker
  listener: RuntimeListener
}

export class Dispatcher {
  private readonly callManager: CallManager
  private readonly eventListeners = new Map<
    string,
    Set<DispatcherHandlerFn<unknown, unknown>>
  >()
  private readonly workerBindings: WorkerBinding[] = []
  private readonly removeFailureListener: () => void
  private readonly onUnhandledError: (error: unknown) => void
  private closed = false

  constructor(
    private readonly pool: WorkerPoolBase,
    options?: DispatcherOptions
  ) {
    this.callManager = new CallManager(options?.callTimeoutMs)
    this.onUnhandledError = options?.onUnhandledError ?? (() => undefined)
    this.bindWorkerListeners()
    this.removeFailureListener = this.pool.addFailureListener(
      (_worker, error) => {
        this.callManager.rejectAll(error)
      }
    )
  }

  public async send(
    message: WorkerMessage,
    options?: Pick<CallOptions, 'signal'>
  ): Promise<void> {
    const worker = await this.pool.acquire(options)
    try {
      this.postMessage(worker, message)
    } catch (cause) {
      const error = new WorkerPostMessageError(cause)
      this.pool.quarantine(worker, error)
      throw error
    } finally {
      if (this.pool.getWorkerState(worker) === 'busy') {
        this.pool.release(worker)
      }
    }
  }

  public async call<R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: CallOptions
  ): Promise<R> {
    const worker = await this.pool.acquire(options)
    try {
      return await this.callOnWorker(worker, message, options)
    } finally {
      if (this.pool.getWorkerState(worker) === 'busy') {
        this.pool.release(worker)
      }
    }
  }

  public async callOnWorker<R = unknown>(
    worker: RuntimeWorker,
    message: WorkerMessage<unknown, R>,
    options?: CallOptions
  ): Promise<R> {
    await this.pool.ready()
    this.throwIfClosed()
    if (options?.signal?.aborted === true) {
      throw new WorkerCallAbortedError(options.signal.reason)
    }
    const state = this.pool.getWorkerState(worker)
    const ownsLease = state === 'idle'
    if (ownsLease) {
      this.pool.reserve(worker)
    } else if (state !== 'busy') {
      throw new WorkerFailedError(
        `Cannot call worker in ${state ?? 'unowned'} state`
      )
    }

    try {
      const { messageWithId, promise, callId } = this.callManager.createCall<R>(
        message,
        options,
        worker
      )
      if (!this.callManager.hasCall(callId)) return await promise

      try {
        this.postMessage(worker, messageWithId)
      } catch (cause) {
        const error = new WorkerPostMessageError(cause)
        this.callManager.rejectCall(callId, error)
        this.pool.quarantine(worker, error)
      }

      try {
        return await promise
      } catch (error) {
        if (
          error instanceof WorkerCallTimeoutError ||
          error instanceof WorkerCallAbortedError ||
          error instanceof WorkerPostMessageError
        ) {
          this.pool.quarantine(worker, error)
        }
        throw error
      }
    } finally {
      if (ownsLease && this.pool.getWorkerState(worker) === 'busy') {
        this.pool.release(worker)
      }
    }
  }

  public async broadcast<R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: BroadcastOptions
  ): Promise<R[]> {
    await this.pool.ready()
    this.throwIfClosed()
    const workers = this.pool.getWorkers()
    const busyWorker = workers.find(
      (worker) => this.pool.getWorkerState(worker) !== 'idle'
    )
    if (busyWorker != null) {
      throw new WorkerFailedError('Broadcast requires every worker to be idle')
    }
    return await Promise.all(
      workers.map(async (worker) => {
        return await this.callOnWorker(worker, message, options)
      })
    )
  }

  public addMessageHandler<P, R, Args extends unknown[]>(
    messageCreator: MessageCreator<P, R, Args>,
    handler: DispatcherHandlerFn<P, R>
  ): void
  public addMessageHandler(type: string, handler: DispatcherHandlerFn): void
  public addMessageHandler<P, R>(
    typeOrCreator: string | MessageCreator<P, R, unknown[]>,
    handler: DispatcherHandlerFn<P, R>
  ): void {
    const type =
      typeof typeOrCreator === 'string'
        ? typeOrCreator
        : typeOrCreator.toString()
    const listeners = this.eventListeners.get(type) ?? new Set()
    listeners.add(handler as unknown as DispatcherHandlerFn<unknown, unknown>)
    this.eventListeners.set(type, listeners)
  }

  public removeMessageHandler<P, R, Args extends unknown[]>(
    messageCreator: MessageCreator<P, R, Args>,
    handler: DispatcherHandlerFn<P, R>
  ): void
  public removeMessageHandler(type: string, handler: DispatcherHandlerFn): void
  public removeMessageHandler<P, R>(
    typeOrCreator: string | MessageCreator<P, R, unknown[]>,
    handler: DispatcherHandlerFn<P, R>
  ): void {
    const type =
      typeof typeOrCreator === 'string'
        ? typeOrCreator
        : typeOrCreator.toString()
    this.eventListeners
      .get(type)
      ?.delete(handler as unknown as DispatcherHandlerFn<unknown, unknown>)
  }

  public get pendingCallCount(): number {
    return this.callManager.pendingCount
  }

  public close(error: Error = new WorkerClosedError()): void {
    if (this.closed) return
    this.closed = true
    this.callManager.close(error)
    this.removeFailureListener()
    for (const { worker, listener } of this.workerBindings) {
      worker.removeEventListener('message', listener)
    }
    this.workerBindings.length = 0
    this.eventListeners.clear()
  }

  public async terminate(options?: {
    mode?: 'drain' | 'cancel'
    timeout?: number
    reason?: unknown
  }): Promise<void> {
    if (options?.mode !== 'drain') this.close()
    await this.pool.terminate(options)
    this.close()
  }

  private bindWorkerListeners(): void {
    for (const worker of this.pool.getWorkers()) {
      const listener: RuntimeListener = (event) => {
        const incoming =
          event != null && typeof event === 'object' && 'data' in event
            ? (event as { data: unknown }).data
            : event
        void this.onMessage(incoming, worker).catch(this.onUnhandledError)
      }
      worker.addEventListener('message', listener)
      this.workerBindings.push({ worker, listener })
    }
  }

  private async onMessage(
    incoming: unknown,
    worker: RuntimeWorker
  ): Promise<void> {
    if (!isWorkerMessage(incoming)) return
    if (this.callManager.handleResponse(incoming)) return

    const listeners = this.eventListeners.get(incoming.type)
    const callId = incoming.meta?.callId
    if (callId != null) {
      if (listeners == null || listeners.size !== 1) {
        const count = listeners?.size ?? 0
        this.replyError(
          worker,
          callId,
          new WorkerProtocolError(
            count === 0
              ? `No parent handler registered for ${incoming.type}`
              : `Expected one parent handler for ${incoming.type}, found ${count}`
          )
        )
        return
      }
      const listener = listeners.values().next().value
      if (listener == null) return
      try {
        const result = await listener(incoming, this.createContext(worker))
        this.reply(worker, callId, result)
      } catch (error) {
        this.replyError(worker, callId, error)
      }
      return
    }

    if (listeners != null) {
      await Promise.all(
        [...listeners].map(async (listener) => {
          await listener(incoming, this.createContext(worker))
        })
      )
    }
  }

  private createContext(worker: RuntimeWorker): DispatcherContext {
    return {
      send: (message) => this.postMessage(worker, message),
      call: this.call.bind(this),
      broadcast: this.broadcast.bind(this),
      addMessageHandler: this.addMessageHandler.bind(this),
      removeMessageHandler: this.removeMessageHandler.bind(this),
    }
  }

  private reply(
    worker: RuntimeWorker,
    callId: string,
    payload: unknown,
    transferList: Transferable[] = []
  ): void {
    this.postMessage(
      worker,
      {
        type: 'RESPONSE',
        payload,
        meta: { callId, isResponse: true, transferList },
      },
      transferList
    )
  }

  private replyError(
    worker: RuntimeWorker,
    callId: string,
    error: unknown
  ): void {
    this.postMessage(worker, {
      type: 'RESPONSE_ERROR',
      payload: serializeError(error),
      error: true,
      meta: { callId, isResponse: true },
    })
  }

  private postMessage(
    worker: RuntimeWorker,
    message: WorkerMessage,
    transferList: Transferable[] = message.meta?.transferList ?? []
  ): void {
    worker.postMessage(message, transferList)
  }

  private throwIfClosed(): void {
    if (this.closed) throw new WorkerClosedError()
  }
}
