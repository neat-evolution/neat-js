import type {
  RuntimeListener,
  RuntimeWorker,
  Transferable,
  WorkerEventType,
  WorkerOptions,
} from '../types.js'

export class Worker implements RuntimeWorker {
  public readonly webWorker: globalThis.Worker

  constructor(scriptURL: string | URL, options: WorkerOptions = {}) {
    const workerOptions: globalThis.WorkerOptions = {
      ...(options.credentials != null
        ? { credentials: options.credentials }
        : {}),
      ...(options.name != null ? { name: options.name } : {}),
      ...(options.type != null ? { type: options.type } : {}),
    }
    this.webWorker = new globalThis.Worker(scriptURL, workerOptions)
  }

  public addEventListener(type: WorkerEventType, listener: RuntimeListener) {
    if (type !== 'exit') {
      this.webWorker.addEventListener(type, listener as EventListener)
    }
  }

  public removeEventListener(type: WorkerEventType, listener: RuntimeListener) {
    if (type !== 'exit') {
      this.webWorker.removeEventListener(type, listener as EventListener)
    }
  }

  public postMessage(message: unknown, transferList?: Transferable[]) {
    this.webWorker.postMessage(message, transferList as Transferable[])
  }

  public terminate() {
    this.webWorker.terminate()
  }
}
