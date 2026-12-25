import {
  type MessagePort,
  Worker as NodeWorker,
  type WorkerOptions as NodeWorkerOptions,
} from 'node:worker_threads'

import { CompatMessageEvent } from '../MessageEvent.js'
import type {
  RuntimeListener,
  RuntimeWorker,
  Transferable,
  WorkerEventType,
  WorkerOptions,
} from '../types.js'

export class Worker implements RuntimeWorker {
  public readonly nodeWorker: NodeWorker
  private readonly listenerMap = new WeakMap<
    RuntimeListener,
    Map<WorkerEventType, RuntimeListener>
  >()

  constructor(scriptURL: string | URL, options: WorkerOptions = {}) {
    const { credentials: _credentials, type: _type, ...nodeOptions } = options
    this.nodeWorker = new NodeWorker(
      scriptURL,
      nodeOptions as NodeWorkerOptions
    )
  }

  public addEventListener(type: WorkerEventType, listener: RuntimeListener) {
    const nodeListener: RuntimeListener = (value) => {
      listener(
        type === 'message' || type === 'messageerror'
          ? new CompatMessageEvent(value)
          : value
      )
    }
    const listeners = this.listenerMap.get(listener) ?? new Map()
    listeners.set(type, nodeListener)
    this.listenerMap.set(listener, listeners)
    this.nodeWorker.on(type, nodeListener)
  }

  public removeEventListener(type: WorkerEventType, listener: RuntimeListener) {
    const listeners = this.listenerMap.get(listener)
    const nodeListener = listeners?.get(type)
    if (nodeListener == null) return
    this.nodeWorker.off(type, nodeListener)
    listeners?.delete(type)
  }

  public postMessage(message: unknown, transferList?: Transferable[]) {
    this.nodeWorker.postMessage(
      message,
      transferList as Array<ArrayBuffer | MessagePort> | undefined
    )
  }

  public async terminate(): Promise<void> {
    await this.nodeWorker.terminate()
  }
}
