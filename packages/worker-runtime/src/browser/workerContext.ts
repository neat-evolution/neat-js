import type {
  ContextEventType,
  RuntimeListener,
  RuntimeWorkerContext,
} from '../types.js'

const scope: DedicatedWorkerGlobalScope | undefined =
  typeof self !== 'undefined' && typeof document === 'undefined'
    ? (self as unknown as DedicatedWorkerGlobalScope)
    : undefined

export const browserWorkerContext: RuntimeWorkerContext = {
  postMessage(message: unknown) {
    scope?.postMessage(message)
  },

  addEventListener(type: ContextEventType, listener: RuntimeListener) {
    scope?.addEventListener(type, listener as EventListener)
  },

  removeEventListener(type: ContextEventType, listener: RuntimeListener) {
    scope?.removeEventListener(type, listener as EventListener)
  },
}
