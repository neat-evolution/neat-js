import { HandlerBase, type HandlerOptions } from './Handler.js'
import { Worker as NodeRuntimeWorker } from './node/Worker.js'
import { nodeWorkerContext } from './node/workerContext.js'
import type { WorkerOptions } from './types.js'
import { WorkerPoolBase, type WorkerPoolOptions } from './WorkerPool.js'

export * from './CallManager.js'
export * from './Dispatcher.js'
export * from './errors.js'
export * from './Handler.js'
export * from './MessageEvent.js'
export * from './messages.js'
export * from './node/hardwareConcurrency.js'
export * from './pages.js'
export * from './types.js'
export * from './WorkerPool.js'

export { NodeRuntimeWorker as Worker }
export { nodeWorkerContext as workerContext }

export class WorkerPool extends WorkerPoolBase {
  constructor(options: WorkerPoolOptions) {
    super(options, (scriptURL, workerOptions: WorkerOptions) => {
      return new NodeRuntimeWorker(scriptURL, workerOptions)
    })
  }
}

export class Handler extends HandlerBase {
  constructor(options?: HandlerOptions) {
    super(nodeWorkerContext, options)
  }
}
