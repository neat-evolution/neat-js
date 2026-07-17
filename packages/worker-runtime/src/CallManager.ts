import {
  deserializeError,
  WorkerCallAbortedError,
  WorkerCallTimeoutError,
  WorkerClosedError,
} from './errors.js'
import type { CallOptions, WorkerMessage } from './types.js'

interface PendingCall {
  owner: object | undefined
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
  timeoutId: ReturnType<typeof setTimeout>
  signal: AbortSignal | undefined
  abortHandler: (() => void) | undefined
}

export interface ManagedCall<T> {
  callId: string
  messageWithId: WorkerMessage
  promise: Promise<T>
}

export class CallManager {
  private callCounter = 0
  private readonly pendingCalls = new Map<string, PendingCall>()
  private closedError: Error | undefined

  constructor(public readonly defaultTimeout = 60_000) {
    if (!Number.isFinite(defaultTimeout) || defaultTimeout <= 0) {
      throw new RangeError('defaultTimeout must be a positive finite number')
    }
  }

  public createCall<T>(
    message: WorkerMessage,
    options?: CallOptions,
    owner?: object
  ): ManagedCall<T> {
    const callId = (this.callCounter++).toString(36)
    const messageWithId: WorkerMessage = {
      ...message,
      meta: { ...message.meta, callId },
    }
    const closedError = this.closedError
    if (closedError != null) {
      return {
        callId,
        messageWithId,
        promise: Promise.reject(closedError),
      }
    }

    const timeout = options?.timeout ?? this.defaultTimeout
    if (!Number.isFinite(timeout) || timeout <= 0) {
      throw new RangeError('timeout must be a positive finite number')
    }

    const signal = options?.signal
    if (signal?.aborted === true) {
      return {
        callId,
        messageWithId,
        promise: Promise.reject(new WorkerCallAbortedError(signal.reason)),
      }
    }

    let resolvePromise: (value: T | PromiseLike<T>) => void = () => undefined
    let rejectPromise: (reason?: unknown) => void = () => undefined
    const promise = new Promise<T>((resolve, reject) => {
      resolvePromise = resolve
      rejectPromise = reject
    })

    const timeoutId = setTimeout(() => {
      this.rejectCall(callId, new WorkerCallTimeoutError(timeout))
    }, timeout)
    const abortSignal = signal
    const abortHandler =
      abortSignal == null
        ? undefined
        : () => {
            this.rejectCall(
              callId,
              new WorkerCallAbortedError(abortSignal.reason)
            )
          }
    if (abortHandler != null) {
      abortSignal?.addEventListener('abort', abortHandler, { once: true })
    }

    this.pendingCalls.set(callId, {
      owner,
      resolve: resolvePromise as (value: unknown) => void,
      reject: rejectPromise,
      timeoutId,
      signal,
      abortHandler,
    })

    return { callId, messageWithId, promise }
  }

  public hasCall(callId: string): boolean {
    return this.pendingCalls.has(callId)
  }

  public get pendingCount(): number {
    return this.pendingCalls.size
  }

  public resolveCall(callId: string, payload: unknown): boolean {
    const call = this.takeCall(callId)
    if (call == null) return false
    call.resolve(payload)
    return true
  }

  public rejectCall(callId: string, error: unknown): boolean {
    const call = this.takeCall(callId)
    if (call == null) return false
    call.reject(error instanceof Error ? error : deserializeError(error))
    return true
  }

  public rejectOwner(owner: object, error: unknown): number {
    let rejected = 0
    for (const [callId, call] of this.pendingCalls) {
      if (call.owner === owner && this.rejectCall(callId, error)) rejected++
    }
    return rejected
  }

  public rejectAll(error: unknown): number {
    let rejected = 0
    for (const callId of [...this.pendingCalls.keys()]) {
      if (this.rejectCall(callId, error)) rejected++
    }
    return rejected
  }

  public close(error: Error = new WorkerClosedError()): void {
    if (this.closedError != null) return
    this.closedError = error
    this.rejectAll(error)
  }

  public handleResponse(message: WorkerMessage): boolean {
    const { callId, isResponse } = message.meta ?? {}
    if (isResponse !== true || callId == null || callId.length === 0) {
      return false
    }
    if (message.error === true) {
      this.rejectCall(callId, message.payload)
    } else {
      this.resolveCall(callId, message.payload)
    }
    return true
  }

  private takeCall(callId: string): PendingCall | undefined {
    const call = this.pendingCalls.get(callId)
    if (call == null) return undefined
    this.pendingCalls.delete(callId)
    clearTimeout(call.timeoutId)
    if (call.signal != null && call.abortHandler != null) {
      call.signal.removeEventListener('abort', call.abortHandler)
    }
    return call
  }
}
