import { Worker } from 'node:worker_threads'
import { describe, expect, it } from 'vite-plus/test'

import { Dispatcher, WorkerPool } from '../src/node.ts'

const workerSource = `
  import { parentPort } from 'node:worker_threads'
  parentPort.postMessage({ type: '__WORKER_READY__', payload: null })
  parentPort.on('message', (message) => {
    if (message.type === 'PING') {
      parentPort.postMessage({
        type: 'RESPONSE',
        payload: { value: message.payload.value + 1 },
        meta: { callId: message.meta.callId, isResponse: true }
      })
    }
  })
`

describe('Node worker transport', () => {
  it('runs a real module worker without compatibility envelope cloning', async () => {
    const workerUrl = new URL(
      `data:text/javascript,${encodeURIComponent(workerSource)}`
    )
    const pool = new WorkerPool({
      createWorker: () => new Worker(workerUrl),
      threadCount: 1,
      startupTimeoutMs: 2_000,
    })
    const dispatcher = new Dispatcher(pool, { callTimeoutMs: 2_000 })

    await expect(
      dispatcher.call<{ value: number }>({
        type: 'PING',
        payload: { value: 41 },
      })
    ).resolves.toEqual({ value: 42 })
    await dispatcher.terminate()
  })
})
