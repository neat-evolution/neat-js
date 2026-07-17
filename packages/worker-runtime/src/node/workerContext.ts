import { type MessagePort, parentPort } from 'node:worker_threads'

import type {
  ContextEventType,
  RuntimeListener,
  RuntimeWorkerContext,
  Transferable,
} from '../types.js'

export const nodeWorkerContext: RuntimeWorkerContext = {
  postMessage(message: unknown, transferList?: Transferable[]) {
    parentPort?.postMessage(
      message,
      transferList as Array<ArrayBuffer | MessagePort> | undefined
    )
  },

  addEventListener(type: ContextEventType, listener: RuntimeListener) {
    if (type !== 'error') parentPort?.on(type, listener)
  },

  removeEventListener(type: ContextEventType, listener: RuntimeListener) {
    if (type !== 'error') parentPort?.off(type, listener)
  },

  close() {
    parentPort?.close()
  },
}
