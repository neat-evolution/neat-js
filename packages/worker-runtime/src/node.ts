import { HandlerBase, type HandlerOptions } from './Handler.js'
import { nodeWorkerContext } from './node/workerContext.js'

export * from './node/hardwareConcurrency.js'
export * from './node/Worker.js'
export * from './CallManager.js'
export * from './createInlineWorker.js'
export * from './Dispatcher.js'
export * from './errors.js'
export * from './Handler.js'
export * from './listenToWorker.js'
export * from './messages.js'
export * from './pages.js'
export * from './types.js'
export * from './WorkerPool.js'

export class Handler extends HandlerBase {
  constructor(options?: HandlerOptions) {
    super(nodeWorkerContext, options)
  }
}
