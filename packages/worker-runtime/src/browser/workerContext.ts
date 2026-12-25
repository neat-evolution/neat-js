import type {
  ContextEventType,
  RuntimeListener,
  RuntimeWorkerContext,
  Transferable,
} from '../types.js'

const scope: DedicatedWorkerGlobalScope | undefined =
  typeof self !== 'undefined' && typeof document === 'undefined'
    ? (self as unknown as DedicatedWorkerGlobalScope)
    : undefined

export const browserWorkerContext: RuntimeWorkerContext = {
  postMessage(message: unknown, transferList?: Transferable[]) {
    scope?.postMessage(message, transferList as globalThis.Transferable[])
  },

  addEventListener(type: ContextEventType, listener: RuntimeListener) {
    scope?.addEventListener(type, listener as EventListener)
  },

  removeEventListener(type: ContextEventType, listener: RuntimeListener) {
    scope?.removeEventListener(type, listener as EventListener)
  },

  close() {
    scope?.close()
  },
}
