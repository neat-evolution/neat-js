# `@neat-evolution/worker-runtime`

The shared worker transport, bounded pool, typed message protocol, and
bidirectional RPC runtime for neat-js. It has conditional Node/browser entry
points and is the only package that owns worker mechanics.

## Runtime model

- `WorkerPool` owns every worker from construction through termination and
  tracks `starting`, `idle`, `busy`, `failed`, `closing`, and `closed` states.
- `Dispatcher` provides bounded parent-to-worker calls, sends, broadcasts, and
  automatic worker-to-parent replies.
- `Handler` registers worker operations and automatically replies with returned
  values or serialized thrown errors.
- `chooseWorkerPageSize` uses the submitted population/species size and worker
  count to target two work-stealing rounds per worker, then caps page size at
  16; `createWorkerPages` applies the chosen stable boundaries.
- Startup, RPC, and shutdown have finite defaults. Calls also accept an
  `AbortSignal`.
- A timed-out, aborted, post-failed, or dead worker is quarantined; late replies
  are ignored.
- `terminate({ mode: 'drain' })` finishes admitted work up to its deadline.
  Cancel shutdown rejects runtime-owned pending work immediately.

## Example

```ts
import {
  createMessage,
  Dispatcher,
  Handler,
  WorkerPool,
} from '@neat-evolution/worker-runtime'

const double = createMessage<number, number>('DOUBLE')

// Parent
const pool = new WorkerPool({
  threadCount: 2,
  taskCount: 32,
  workerScriptUrl: new URL('./worker.js', import.meta.url),
  workerOptions: { type: 'module' },
})
const dispatcher = new Dispatcher(pool, { callTimeoutMs: 10_000 })
const value = await dispatcher.call(double(21))
await dispatcher.terminate({ mode: 'drain' })

// worker.js
const handler = new Handler()
handler.register(double, (value) => value * 2)
handler.ready()
```

Call `ready()` only after all required worker handlers are registered. A
broadcast requires every worker to be idle so it cannot overlap leased work.

The protocol uses neutral message/RPC terminology: `send` is one-way delivery,
`call` is request/response, and `broadcast` is one-to-many. Evolutionary tasks
are messages rather than Flux/Redux “actions.”
