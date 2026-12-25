import { HandlerBase } from './Handler.ts'
import type {
  AppWorker,
  RuntimeListener,
  RuntimeWorkerContext,
} from './types.ts'

/**
 * A worker that runs in this thread, for when there are no real ones. Messages are copied and
 * arrive later, as they do with a real worker, so the page can draw between two of them.
 *
 * @param setUp Registers the handlers. It must also call `handler.ready()`.
 */
export function createInlineWorker(
  setUp: (handler: HandlerBase) => void
): AppWorker {
  const { port1, port2 } = new MessageChannel()
  const scope: RuntimeWorkerContext = {
    postMessage: (message) => port2.postMessage(message),
    addEventListener: (type, listener) =>
      port2.addEventListener(type, listener as EventListener),
    removeEventListener: (type, listener) =>
      port2.removeEventListener(type, listener as EventListener),
  }
  const handler = new HandlerBase(scope)
  const worker = {
    postMessage: (message: unknown) => port1.postMessage(message),
    terminate: () => {
      handler.close()
      port1.close()
    },
    addEventListener: (type: string, listener: RuntimeListener) =>
      port1.addEventListener(type, listener as EventListener),
    removeEventListener: (type: string, listener: RuntimeListener) =>
      port1.removeEventListener(type, listener as EventListener),
  }
  setUp(handler)
  port1.start()
  port2.start()
  return worker
}
