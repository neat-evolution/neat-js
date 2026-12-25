import { Worker as BrowserRuntimeWorker } from './browser/Worker.js'
import { browserWorkerContext } from './browser/workerContext.js'
import { HandlerBase, type HandlerOptions } from './Handler.js'
import type { WorkerOptions } from './types.js'
import { WorkerPoolBase, type WorkerPoolOptions } from './WorkerPool.js'

export * from './browser/hardwareConcurrency.js'
export * from './CallManager.js'
export * from './Dispatcher.js'
export * from './errors.js'
export * from './Handler.js'
export * from './MessageEvent.js'
export * from './messages.js'
export * from './pages.js'
export * from './types.js'
export * from './WorkerPool.js'

export { BrowserRuntimeWorker as Worker }
export { browserWorkerContext as workerContext }

export class WorkerPool extends WorkerPoolBase {
  constructor(options: WorkerPoolOptions) {
    super(options, (scriptURL, workerOptions: WorkerOptions) => {
      return new BrowserRuntimeWorker(scriptURL, workerOptions)
    })
  }
}

export class Handler extends HandlerBase {
  constructor(options?: HandlerOptions) {
    super(browserWorkerContext, options)
  }
}
