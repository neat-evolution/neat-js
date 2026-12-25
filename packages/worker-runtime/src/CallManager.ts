import {
  deserializeError,
  WorkerCallAbortedError,
  WorkerCallTimeoutError,
  WorkerClosedError,
} from './errors.ts'
import type { CallOptions, WorkerMessage } from './types.ts'

interface PendingCall {
  owner: object | undefined
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
  timeoutId: ReturnType<typeof setTimeout> | undefined
  signal: AbortSignal | undefined
  abortHandler: (() => void) | undefined
}

export interface ManagedCall<T> {
  callId: string
  messageWithId: WorkerMessage
  promise: Promise<T>
}

export class CallManager {
  public readonly defaultTimeout: number | undefined
  private callCounter = 0
  private readonly pendingCalls = new Map<string, PendingCall>()
  private closedError: Error | undefined

  /** Calls have no time limit unless one is given here or with the call. */
  constructor(defaultTimeout?: number) {
    assertTimeout(defaultTimeout, 'defaultTimeout')
    this.defaultTimeout = defaultTimeout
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
    assertTimeout(timeout, 'timeout')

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

    const timeoutId =
      timeout == null
        ? undefined
        : setTimeout(() => {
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

function assertTimeout(value: number | undefined, name: string): void {
  if (value != null && (!Number.isFinite(value) || value <= 0)) {
    throw new RangeError(`${name} must be a positive finite number`)
  }
}
