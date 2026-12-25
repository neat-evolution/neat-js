import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { Worker } from 'node:worker_threads'

const workerSource = `
  import { parentPort } from 'node:worker_threads'
  parentPort.postMessage({ type: '__WORKER_READY__', payload: null })
  parentPort.on('message', (message) => {
    parentPort.postMessage({
      type: 'RESPONSE',
      payload: message.payload + 1,
      meta: { callId: message.meta.callId, isResponse: true }
    })
  })
`

const workerUrl = new URL(
  `data:text/javascript,${encodeURIComponent(workerSource)}`
)

async function verifyRuntime(runtime) {
  const pool = new runtime.WorkerPool({
    createWorker: () => new Worker(workerUrl),
    threadCount: 1,
    startupTimeoutMs: 2_000,
  })
  const dispatcher = new runtime.Dispatcher(pool, { callTimeoutMs: 2_000 })
  assert.equal(await dispatcher.call({ type: 'INCREMENT', payload: 41 }), 42)
  await dispatcher.terminate()
}

await verifyRuntime(await import('../dist/esm/node.js'))

const require = createRequire(import.meta.url)
await verifyRuntime(require('../dist/cjs/node.js'))

console.log('worker-runtime ESM and CommonJS built artifacts passed')
