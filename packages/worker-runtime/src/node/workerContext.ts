import { parentPort } from 'node:worker_threads'

import type {
  ContextEventType,
  RuntimeListener,
  RuntimeWorkerContext,
} from '../types.ts'

export const nodeWorkerContext: RuntimeWorkerContext = {
  postMessage(message: unknown) {
    parentPort?.postMessage(message)
  },

  addEventListener(type: ContextEventType, listener: RuntimeListener) {
    if (type !== 'error') parentPort?.on(type, listener)
  },

  removeEventListener(type: ContextEventType, listener: RuntimeListener) {
    if (type !== 'error') parentPort?.off(type, listener)
  },
}
