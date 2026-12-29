# Change Log - @neat-evolution/worker-runtime

<!-- This log was last generated on Tue, 29 Dec 2026 08:43:49 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.4.1

Tue, 29 Dec 2026 08:43:49 GMT

### Patches

- Adopt @heygrady/worker-shim, @heygrady/worker-pool, and @heygrady/worker-rpc while keeping the public API and behavior backwards-compatible. (github@heygrady.net)

## 0.4.0

Sun, 27 Dec 2026 05:17:56 GMT

### Minor changes

- Add Deno export condition for Web Worker parity. (github@heygrady.net)

## 0.3.0

Sat, 26 Dec 2026 00:09:06 GMT

### Minor changes

- Several dispatchers can use one pool at the same time. A free worker goes to the dispatcher that has the fewest workers. `dispatcher.startWith` sets the first message for each worker, `dispatcher.leave` gives the workers back, and `handler.channel` holds what a worker registers for one dispatcher (not-known)

### Patches

- Rewrite the README and describe the package in package.json. (not-known)

## 0.2.0

Fri, 25 Dec 2026 17:14:37 GMT

### Minor changes

- A pool takes `createWorker`, a function that starts the worker file of the app. Calls have no time limit unless one is set. A worker that cannot start reports its cause. `createInlineWorker` runs the handlers in the calling thread. (github@heygrady.net)
- First release. Starts and pools workers in Node and in browsers, with typed messages, calls in both directions, limits and timeouts. Replaces worker-actions, worker-pool and worker-threads. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
