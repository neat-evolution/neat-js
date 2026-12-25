import type {
  MessagePort,
  WorkerOptions as NodeWorkerOptions,
} from 'node:worker_threads'

export type Transferable = ArrayBuffer | MessagePort

export type WorkerEventType = 'message' | 'error' | 'messageerror' | 'exit'
export type ContextEventType = 'message' | 'error' | 'messageerror'
export type RuntimeListener = (event: unknown) => void

export interface RuntimeWorker {
  addEventListener(type: WorkerEventType, listener: RuntimeListener): void
  removeEventListener(type: WorkerEventType, listener: RuntimeListener): void
  postMessage(message: unknown, transferList?: Transferable[]): void
  terminate(): Promise<void> | void
}

export interface RuntimeWorkerContext {
  addEventListener(type: ContextEventType, listener: RuntimeListener): void
  removeEventListener(type: ContextEventType, listener: RuntimeListener): void
  postMessage(message: unknown, transferList?: Transferable[]): void
  close(): void
}

export type RequestCredentials = 'include' | 'omit' | 'same-origin'
export type WorkerType = 'classic' | 'module'

export interface WebWorkerOptions {
  credentials?: RequestCredentials
  name?: string
  type?: WorkerType
}

export type WorkerOptions = NodeWorkerOptions & WebWorkerOptions

export interface WorkerMessage<P = unknown, R = unknown> {
  type: string
  payload: P
  error?: boolean
  readonly __responseType?: R
  meta?: {
    callId?: string
    isResponse?: boolean
    transferList?: Transferable[]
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
  timeout?: number
  signal?: AbortSignal
}

export interface BroadcastOptions extends CallOptions {}

export interface DispatcherContext {
  send: (message: WorkerMessage) => void
  call: <R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: CallOptions
  ) => Promise<R>
  broadcast: <R = unknown>(
    message: WorkerMessage<unknown, R>,
    options?: BroadcastOptions
  ) => Promise<R[]>
  addMessageHandler: (type: string, handler: DispatcherHandlerFn) => void
  removeMessageHandler: (type: string, handler: DispatcherHandlerFn) => void
}

export interface WorkerContext<P = unknown> {
  message: WorkerMessage<P>
  send: (message: WorkerMessage) => void
  transfer: (transferables: Transferable[]) => void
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
