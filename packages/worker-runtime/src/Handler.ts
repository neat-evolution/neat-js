import { CallManager } from './CallManager.ts'
import {
  errorFromEvent,
  serializeError,
  WorkerClosedError,
  WorkerPostMessageError,
  WorkerProtocolError,
} from './errors.ts'
import { isWorkerMessage, toChannel, withoutChannel } from './messages.ts'
import { postErrorReply } from './postErrorReply.ts'
import type {
  CallOptions,
  MessageCreator,
  RuntimeListener,
  RuntimeWorkerContext,
  WorkerContext,
  WorkerHandlerFn,
  WorkerMessage,
} from './types.ts'
import { WORKER_ERROR, WORKER_READY } from './WorkerPool.ts'

export interface HandlerOptions {
  callTimeoutMs?: number
  onUnhandledError?: (error: unknown) => void
}

/** Tells a worker to forget what one dispatcher registered. */
export const CLOSE_CHANNEL = '__CLOSE_CHANNEL__'

export class HandlerBase {
  private readonly scope: RuntimeWorkerContext
  private readonly options: HandlerOptions | undefined
  private readonly channels = new Map<string, HandlerBase>()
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

  constructor(scope: RuntimeWorkerContext, options?: HandlerOptions) {
    this.scope = scope
    this.options = options
    this.callManager = new CallManager(options?.callTimeoutMs)
    this.onUnhandledError = options?.onUnhandledError ?? (() => undefined)
    this.messageListener = (event) => {
      void this.handleMessage(event).catch(this.onUnhandledError)
    }
    this.errorListener = (event) => {
      const error = errorFromEvent(event) ?? new Error('Unknown worker error')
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

  /**
   * A handler for the messages of one dispatcher only. Its name is `message.meta.channel` in the
   * context of a message. It lives until that dispatcher leaves the pool.
   */
  public channel(name: string): HandlerBase {
    this.channels.get(name)?.close()
    const channel = new HandlerBase(
      {
        postMessage: (message) =>
          this.postMessage(toChannel(message as WorkerMessage, name)),
        // Messages come from `handleMessage` below, and this handler already reports errors.
        addEventListener: () => undefined,
        removeEventListener: () => this.channels.delete(name),
      },
      this.options
    )
    this.channels.set(name, channel)
    return channel
  }

  public unregister(type: string): void {
    this.handlers.delete(type)
  }

  /** Send a message to the main thread without waiting for an answer. */
  public send(message: WorkerMessage): void {
    this.throwIfClosed()
    this.postMessage(message)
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
    for (const channel of this.channels.values()) channel.close(error)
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
    const name = message.meta?.channel
    const channel = name == null ? undefined : this.channels.get(name)
    if (channel != null) {
      if (message.type === CLOSE_CHANNEL) channel.close()
      else await channel.handleMessage(withoutChannel(message))
      return
    }
    // A late answer for a dispatcher that left. This handler counts its own calls from 0 too.
    if (name != null && message.meta?.isResponse === true) return
    if (this.callManager.handleResponse(message)) return

    const handler = this.handlers.get(message.type)
    const callId = message.meta?.callId
    if (handler == null) {
      if (callId != null) {
        this.replyError(
          message,
          new WorkerProtocolError(
            `No worker handler registered for ${message.type}`
          )
        )
      }
      return
    }

    const context: WorkerContext = {
      message,
      send: (outgoing) => this.postMessage(outgoing),
      call: this.call.bind(this),
    }
    try {
      const result = await handler(message.payload, context)
      if (callId != null) this.reply(message, result)
    } catch (error) {
      if (callId != null) this.replyError(message, error)
      else this.onUnhandledError(error)
    }
  }

  private reply({ meta }: WorkerMessage, payload: unknown): void {
    this.postMessage({
      type: 'RESPONSE',
      payload,
      meta: { ...meta, isResponse: true },
    })
  }

  private replyError({ meta }: WorkerMessage, error: unknown): void {
    postErrorReply((message) => this.postMessage(message), meta, error)
  }

  private postMessage(message: WorkerMessage): void {
    this.scope.postMessage(message)
  }

  private throwIfClosed(): void {
    if (this.closed) throw new WorkerClosedError('Worker handler is closed')
  }
}
