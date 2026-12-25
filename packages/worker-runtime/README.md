# `@neat-evolution/worker-runtime`

Runs work in workers, in Node and in browsers: a pool, typed messages, and calls in both
directions. It knows nothing about evolution. Most apps should use
[`evolution-session`](../evolution-session/README.md), which is built on this package.

## Example

The app starts its own workers. The usual `new Worker(new URL(…))` lets a bundler such as Vite find
the worker file.

```ts
// double.ts
import { createMessage } from '@neat-evolution/worker-runtime'

export const double = createMessage<number, number>('DOUBLE')
```

```ts
// double.worker.ts
import { Handler } from '@neat-evolution/worker-runtime'
import { double } from './double.ts'

const handler = new Handler()
handler.register(double, (value) => value * 2)
handler.ready()
```

```ts
// main.ts
import { Worker } from 'node:worker_threads' // leave this line out in a browser
import { Dispatcher, WorkerPool } from '@neat-evolution/worker-runtime'
import { double } from './double.ts'

const pool = new WorkerPool({
  createWorker: () =>
    new Worker(new URL('./double.worker.ts', import.meta.url)), // a browser needs { type: 'module' }
  threadCount: 2,
})
const dispatcher = new Dispatcher(pool)
console.log(await dispatcher.call(double(21))) // 42
await dispatcher.terminate()
```

Call `ready()` after every handler is registered.

## The parts

- `WorkerPool` owns its workers from start to stop and lends each one out for one call at a time.
  More calls than workers wait in line.
- `Dispatcher` sends messages: `call` waits for an answer, `send` does not, and `broadcast` calls
  every worker. A broadcast needs every worker to be free. `startWith` sets a message that each worker
  gets before its first `call`.
- `Handler` runs in the worker. It answers with what a handler returns or throws, and its `call`
  asks the main thread for something.
- `chooseWorkerPageSize` and `createWorkerPages` split many small jobs into pages, so that messages
  do not cost more than the work.

## Several dispatchers on one pool

Each `Dispatcher` has a channel of its own, so several can use one pool at the same time. In the
worker, `handler.channel(message.meta.channel)` registers handlers for one of them only. A message
without a handler there goes to the handler itself.

A free worker goes to the dispatcher that has the fewest workers. `dispatcher.leave()` ends one
dispatcher: its calls fail at once, the workers forget its channel, and the pool goes on for the others.

## Limits and failures

- A call has no time limit unless you set one with `callTimeoutMs`, or with `timeout` for one call.
  Timers keep running while a laptop sleeps or a browser freezes a tab, so a limit would end good
  work.
- Workers have 30 seconds to report ready (`startupTimeoutMs`).
- When one worker fails, the whole pool stops, and every waiting call gets the error. A worker that
  could not start is reported with its cause and with the code that made it, which names the file.
- `terminate()` stops at once. `terminate({ mode: 'drain' })` first finishes the work that was
  already asked for.
- Calls take an `AbortSignal`. Aborting a running call stops the pool, because a worker cannot be
  interrupted in any other way.
