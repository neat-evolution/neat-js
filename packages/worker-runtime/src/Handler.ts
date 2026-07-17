import { CallManager } from './CallManager.js'
import {
  errorFromEvent,
  serializeError,
  WorkerClosedError,
  WorkerPostMessageError,
  WorkerProtocolError,
} from './errors.js'
import { isWorkerMessage } from './messages.js'
import type {
  CallOptions,
  MessageCreator,
  RuntimeListener,
  RuntimeWorkerContext,
  Transferable,
  WorkerContext,
  WorkerHandlerFn,
  WorkerMessage,
} from './types.js'
import { WORKER_ERROR, WORKER_READY } from './WorkerPool.js'

export interface HandlerOptions {
  callTimeoutMs?: number
  onUnhandledError?: (error: unknown) => void
  /** @deprecated Readiness is explicit; this option is accepted but ignored. */
  readyTimeoutMs?: number
}

export class HandlerBase {
  private readonly handlers = new Map<
    string,
    WorkerHandlerFn<unknown, unknown>
  >()
  private readonly callManager: CallManager
  private readonly messageListener: RuntimeListener
  private readonly errorListener: RuntimeListener
  private readonly onUnhandledError: (error: unknown) => void
  private isReady = false
  private closed = false

  constructor(
    private readonly scope: RuntimeWorkerContext,
    options?: HandlerOptions
  ) {
    this.callManager = new CallManager(options?.callTimeoutMs)
    this.onUnhandledError = options?.onUnhandledError ?? (() => undefined)
    this.messageListener = (event) => {
      void this.handleMessage(event).catch(this.onUnhandledError)
    }
    this.errorListener = (event) => {
      const error = errorFromEvent(event, 'Unknown worker error')
      try {
        this.postMessage({
          type: WORKER_ERROR,
          payload: serializeError(error),
          error: true,
        })
      } catch (postError) {
        this.onUnhandledError(postError)
      }
    }
    this.scope.addEventListener('message', this.messageListener)
    this.scope.addEventListener('error', this.errorListener)
  }

  public ready(): void {
    if (this.closed || this.isReady) return
    this.isReady = true
    this.postMessage({ type: WORKER_READY, payload: null })
  }

  public register<P, Args extends unknown[], R>(
    messageCreator: MessageCreator<P, R, Args>,
    handler: WorkerHandlerFn<P, R>
  ): void
  public register<P, R>(type: string, handler: WorkerHandlerFn<P, R>): void
  public register<P, R>(
    typeOrCreator: string | MessageCreator<P, R, unknown[]>,
    handler: WorkerHandlerFn<P, R>
  ): void {
    const type =
      typeof typeOrCreator === 'string'
        ? typeOrCreator
        : typeOrCreator.toString()
    this.handlers.set(
      type,
      handler as unknown as WorkerHandlerFn<unknown, unknown>
    )
  }

  public unregister(type: string): void {
    this.handlers.delete(type)
  }

  public async call<T>(
    message: WorkerMessage,
    options?: CallOptions
  ): Promise<T> {
    this.throwIfClosed()
    const { messageWithId, promise, callId } = this.callManager.createCall<T>(
      message,
      options
    )
    if (!this.callManager.hasCall(callId)) return await promise
    try {
      this.postMessage(messageWithId)
    } catch (cause) {
      this.callManager.rejectCall(callId, new WorkerPostMessageError(cause))
    }
    return await promise
  }

  public get pendingCallCount(): number {
    return this.callManager.pendingCount
  }

  public close(error: Error = new WorkerClosedError()): void {
    if (this.closed) return
    this.closed = true
    this.callManager.close(error)
    this.scope.removeEventListener('message', this.messageListener)
    this.scope.removeEventListener('error', this.errorListener)
    this.handlers.clear()
  }

  private async handleMessage(incoming: unknown): Promise<void> {
    const message =
      incoming != null && typeof incoming === 'object' && 'data' in incoming
        ? (incoming as { data: unknown }).data
        : incoming
    if (!isWorkerMessage(message)) return
    if (this.callManager.handleResponse(message)) return

    const handler = this.handlers.get(message.type)
    const callId = message.meta?.callId
    if (handler == null) {
      if (callId != null) {
        this.replyError(
          callId,
          new WorkerProtocolError(
            `No worker handler registered for ${message.type}`
          )
        )
      }
      return
    }

    const transferList: Transferable[] = []
    const context: WorkerContext = {
      message,
      send: (outgoing) => this.postMessage(outgoing),
      transfer: (items) => transferList.push(...items),
      call: this.call.bind(this),
    }
    try {
      const result = await handler(message.payload, context)
      if (callId != null) this.reply(callId, result, transferList)
    } catch (error) {
      if (callId != null) this.replyError(callId, error)
      else this.onUnhandledError(error)
    }
  }

  private reply(
    callId: string,
    payload: unknown,
    transferList: Transferable[]
  ): void {
    this.postMessage(
      {
        type: 'RESPONSE',
        payload,
        meta: { callId, isResponse: true, transferList },
      },
      transferList
    )
  }

  private replyError(callId: string, error: unknown): void {
    this.postMessage({
      type: 'RESPONSE_ERROR',
      payload: serializeError(error),
      error: true,
      meta: { callId, isResponse: true },
    })
  }

  private postMessage(
    message: WorkerMessage,
    transferList: Transferable[] = message.meta?.transferList ?? []
  ): void {
    this.scope.postMessage(message, transferList)
  }

  private throwIfClosed(): void {
    if (this.closed) throw new WorkerClosedError('Worker handler is closed')
  }
}
