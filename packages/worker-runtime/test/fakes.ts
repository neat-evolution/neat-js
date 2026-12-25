import type {
  ContextEventType,
  RuntimeListener,
  RuntimeWorker,
  RuntimeWorkerContext,
  Transferable,
  WorkerEventType,
  WorkerMessage,
} from '../src/index.js'
import { WORKER_READY } from '../src/index.js'

type PostHandler = (message: WorkerMessage, worker: FakeWorker) => void

export class FakeWorker implements RuntimeWorker {
  private readonly listeners = new Map<WorkerEventType, Set<RuntimeListener>>()
  public readonly posted: WorkerMessage[] = []
  public terminateCount = 0
  public postHandler: PostHandler | undefined
  public postError: unknown
  public terminateError: unknown

  constructor(options?: { ready?: boolean }) {
    if (options?.ready !== false) {
      queueMicrotask(() => {
        this.emit('message', { type: WORKER_READY, payload: null })
      })
    }
  }

  public addEventListener(type: WorkerEventType, listener: RuntimeListener) {
    const listeners = this.listeners.get(type) ?? new Set()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  public removeEventListener(type: WorkerEventType, listener: RuntimeListener) {
    this.listeners.get(type)?.delete(listener)
  }

  public postMessage(message: unknown, _transferList?: Transferable[]) {
    if (this.postError != null) throw this.postError
    const workerMessage = message as WorkerMessage
    this.posted.push(workerMessage)
    this.postHandler?.(workerMessage, this)
  }

  public async terminate(): Promise<void> {
    this.terminateCount++
    if (this.terminateError != null) throw this.terminateError
  }

  public emit(type: WorkerEventType, value: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(value)
  }

  public listenerCount(type: WorkerEventType): number {
    return this.listeners.get(type)?.size ?? 0
  }
}

export class FakeWorkerContext implements RuntimeWorkerContext {
  private readonly listeners = new Map<ContextEventType, Set<RuntimeListener>>()
  public readonly posted: WorkerMessage[] = []
  public postHandler:
    | ((message: WorkerMessage, context: FakeWorkerContext) => void)
    | undefined
  public postError: unknown
  public closeCount = 0

  public addEventListener(type: ContextEventType, listener: RuntimeListener) {
    const listeners = this.listeners.get(type) ?? new Set()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  public removeEventListener(
    type: ContextEventType,
    listener: RuntimeListener
  ) {
    this.listeners.get(type)?.delete(listener)
  }

  public postMessage(message: unknown, _transferList?: Transferable[]) {
    if (this.postError != null) throw this.postError
    const workerMessage = message as WorkerMessage
    this.posted.push(workerMessage)
    this.postHandler?.(workerMessage, this)
  }

  public close(): void {
    this.closeCount++
  }

  public emit(type: ContextEventType, value: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(value)
  }

  public listenerCount(type: ContextEventType): number {
    return this.listeners.get(type)?.size ?? 0
  }
}

export const responseTo = (
  message: WorkerMessage,
  payload: unknown,
  error = false
): WorkerMessage => ({
  type: error ? 'RESPONSE_ERROR' : 'RESPONSE',
  payload,
  ...(error ? { error: true } : {}),
  meta: {
    ...(message.meta?.callId != null ? { callId: message.meta.callId } : {}),
    isResponse: true,
  },
})
