# Change Log - @neat-evolution/worker-runtime

<!-- This log was last generated on Fri, 25 Dec 2026 17:14:37 GMT and should not be manually modified. -->

<!-- Start content -->

## 0.2.0

Fri, 25 Dec 2026 17:14:37 GMT

### Minor changes

- A pool takes `createWorker`, a function that starts the worker file of the app. Calls have no time limit unless one is set. A worker that cannot start reports its cause. `createInlineWorker` runs the handlers in the calling thread. (github@heygrady.net)
- First release. Starts and pools workers in Node and in browsers, with typed messages, calls in both directions, limits and timeouts. Replaces worker-actions, worker-pool and worker-threads. (github@heygrady.net)
- BREAKING: ES modules only, for Node 24 or newer. The CommonJS build and the copy of `src` are gone, and files moved from `dist/esm` to `dist`. (github@heygrady.net)
