import type { AppWorker, WorkerEventType } from './types.ts'

type Listener = (value: unknown) => void

interface NodeWorker extends AppWorker {
  on: (type: string, listener: Listener) => unknown
  off: (type: string, listener: Listener) => unknown
}

interface WebWorker extends AppWorker {
  addEventListener: (type: string, listener: Listener) => void
  removeEventListener: (type: string, listener: Listener) => void
}

const isNodeWorker = (worker: AppWorker): worker is NodeWorker =>
  'on' in worker && typeof worker.on === 'function'

const isWebWorker = (worker: AppWorker): worker is WebWorker =>
  'addEventListener' in worker && typeof worker.addEventListener === 'function'

/**
 * Listen to a worker from a browser or from `node:worker_threads`. The listener gets the message
 * itself, the error or error event, or the exit code. Call the returned function to stop.
 */
export function listenToWorker(
  worker: AppWorker,
  type: WorkerEventType,
  listener: Listener
): () => void {
  if (isNodeWorker(worker)) {
    worker.on(type, listener)
    return () => {
      worker.off(type, listener)
    }
  }
  if (isWebWorker(worker)) {
    const onEvent: Listener =
      type === 'message'
        ? (event) => listener((event as MessageEvent<unknown>).data)
        : listener
    worker.addEventListener(type, onEvent)
    return () => worker.removeEventListener(type, onEvent)
  }
  throw new TypeError('createWorker must return a Worker')
}
