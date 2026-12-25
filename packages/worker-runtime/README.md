# @neat-evolution/worker-runtime

Starts, calls, and stops a pool of workers with typed messages in Node and browsers.

It knows nothing about evolution. Most apps should use
[`@neat-evolution/evolution-session`](../evolution-session/README.md), which is built on this
package. Install it directly when you have other work to run in workers.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the package:

```sh
npm install @neat-evolution/worker-runtime
```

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
  every worker. A broadcast needs every worker to be free.
- `Handler` runs in the worker. It answers with what a handler returns or throws, and its `call`
  asks the main thread for something.
- `chooseWorkerPageSize` and `createWorkerPages` split many small jobs into pages, so that messages
  do not cost more than the work.
- `createInlineWorker(setUp)` runs handlers in the calling thread over a `MessageChannel`, so
  messages are copied and arrive asynchronously without spawning real workers.
- `hardwareConcurrency` reports the available parallelism (at least `1`) in Node and browsers.

## Limits and failures

- A call has no time limit unless you set one with `callTimeoutMs`, or with `timeout` for one call.
  Timers keep running while a laptop sleeps or a browser freezes a tab, so a limit would end good
  work.
- Workers have 30 seconds to report ready (`startupTimeoutMs`).
- When one worker fails, the whole pool stops, and every waiting call gets the error. A worker that
  could not start is reported with its cause and with the code that made it, which names the file.
- `terminate()` stops at once. `terminate({ mode: 'drain' })` first lets running calls finish, for
  at most 30 seconds (`shutdownTimeoutMs`).
- Calls take an `AbortSignal`. Aborting a running call stops the pool, because a worker cannot be
  interrupted in any other way.

## License

MIT. See [LICENSE](../../LICENSE).
