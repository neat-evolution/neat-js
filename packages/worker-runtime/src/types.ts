export type WorkerEventType = 'message' | 'error' | 'messageerror' | 'exit'
export type ContextEventType = 'message' | 'error' | 'messageerror'
export type RuntimeListener = (event: unknown) => void

/**
 * A worker that the app made with `new Worker(…)`. It is the browser's own `Worker`, or the one
 * from `node:worker_threads`.
 */
export interface AppWorker {
  postMessage: (message: unknown) => void
  terminate: () => unknown
}

export interface RuntimeWorkerContext {
  addEventListener(type: ContextEventType, listener: RuntimeListener): void
  removeEventListener(type: ContextEventType, listener: RuntimeListener): void
  postMessage(message: unknown): void
}

export interface WorkerMessage<P = unknown, R = unknown> {
  type: string
  payload: P
  error?: boolean
  readonly __responseType?: R
  meta?: {
    callId?: string
    isResponse?: boolean
    /** Which dispatcher this belongs to. Several can use the same workers. */
    channel?: string
    [key: string]: unknown
  }
}

export type MessageCreator<
  P = unknown,
  R = unknown,
  Args extends unknown[] = [payload: P],
> = ((...args: Args) => WorkerMessage<P, R>) & {
  toString(): string
}

export interface CallOptions {
  /** Fail after this many milliseconds. There is no limit when left out. */
  timeout?: number
  signal?: AbortSignal
}

export interface DispatcherContext {
  send: (message: WorkerMessage) => void
  call: <R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: CallOptions
  ) => Promise<R>
  broadcast: <R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: CallOptions
  ) => Promise<R[]>
  addMessageHandler: (type: string, handler: DispatcherHandlerFn) => void
  removeMessageHandler: (type: string, handler: DispatcherHandlerFn) => void
}

export interface WorkerContext<P = unknown> {
  message: WorkerMessage<P>
  send: (message: WorkerMessage) => void
  call: <R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: CallOptions
  ) => Promise<R>
}

export type DispatcherHandlerFn<P = unknown, R = unknown> = (
  message: WorkerMessage<P, R>,
  context: DispatcherContext
) => Promise<R> | R

export type WorkerHandlerFn<P = unknown, R = unknown> = (
  payload: P,
  context: WorkerContext<P>
) => Promise<R> | R
