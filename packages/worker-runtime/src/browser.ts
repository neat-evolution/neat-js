import { browserWorkerContext } from './browser/workerContext.ts'
import { HandlerBase, type HandlerOptions } from './Handler.ts'

export * from './browser/hardwareConcurrency.ts'
export * from './CallManager.ts'
export * from './createInlineWorker.ts'
export * from './Dispatcher.ts'
export * from './errors.ts'
export * from './Handler.ts'
export * from './listenToWorker.ts'
export * from './messages.ts'
export * from './pages.ts'
export * from './types.ts'
export * from './WorkerPool.ts'

export class Handler extends HandlerBase {
  constructor(options?: HandlerOptions) {
    super(browserWorkerContext, options)
  }
}
