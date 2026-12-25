import type { AppWorker, RuntimeListener, WorkerEventType } from '../types.js'

/** Starts a worker from the URL of its script. */
export class Worker implements AppWorker {
  public readonly webWorker: globalThis.Worker

  constructor(
    scriptURL: string | URL,
    options: { name?: string; type?: 'module' } = {}
  ) {
    this.webWorker = new globalThis.Worker(scriptURL, options)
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

  public postMessage(message: unknown) {
    this.webWorker.postMessage(message)
  }

  public terminate() {
    this.webWorker.terminate()
  }
}
