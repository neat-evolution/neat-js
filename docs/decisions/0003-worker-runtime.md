# 0003: One worker runtime

- Status: decided. [0008](0008-sessions-take-objects.md) changed the time limit of calls and the script URLs
- Date: 2026-07-16

**Decision:** `@neat-evolution/worker-runtime` owns everything about running workers. It replaced
`worker-threads` (the Node and browser difference), `worker-pool` (which worker is free) and
`worker-actions` (messages and replies).

## Why

Stopping a run cleanly needs all three parts to cooperate, and no single package could do it. In the
old pool, `terminate()` stopped only idle workers, because a busy one had already been taken off its
list. Waiting for workers to start had no time limit.

The runtime tracks each worker from start to stop. Startup and shutdown each have a limit, 30 seconds
by default. Calls can time out or be cancelled with an `AbortSignal`. A worker that times out or
fails is not used again.

## What it does not do

It knows nothing about genomes. `worker-evaluator` and `worker-reproducer` define their own messages
on top of it. Neither depends on the other, so either can be used alone.

## Cost

The old packages have no compatibility layer, so code that imported them has to change. The worker
script URLs that `worker-evaluator` and `worker-reproducer` use by default work in Node. A browser
bundler such as Vite needs its own `workerScriptUrl` for each.

`evaluation-schedule` imports two small page-size functions from the runtime, so it is installed
even when evaluation is local.
