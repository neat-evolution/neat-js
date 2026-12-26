---
title: One set of `Environment` methods, which may be async
status: open
track: session
created: 2026-12-25
updated: 2026-12-25
---

`Environment` (`packages/environment/src/Environment.ts:13-39`) defines six evaluate methods plus
an `isAsync` flag, and `evaluate` stays required even when `isAsync` is `true`. No environment in
this repository or in the main app is async, and nothing calls `evaluateIndependent`—only tests
implement them. Every app author meets this extra branching as the first interface they implement.

Async tasks stay possible (owner, 2026-12-25): a simulation in another worker or on a server, scores
that come back from the GPU, or data that has to be loaded first. The last one has no place today,
because `EnvironmentFactory` has to return the environment at once
(`packages/environment/src/EnvironmentFactory.ts:3`).

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 2).
Coordinate with the main app before releasing, because its environment packages must drop `isAsync`.
Coordinate with [261225-repo-fold-packages](261225-repo-fold-packages.md) if shipping both
`Environment` changes in the same release.

**Target shape:**

- `evaluate`, `evaluateGroup?`, and `evaluateBatch?`, each allowed to return `T | Promise<T>`.
- Delete `isAsync` and the three `*Async` method names. A task becomes async by returning a promise.
- `EnvironmentFactory` may return a promise, and the worker waits for it before it answers
  `START_WORKER` (`packages/evolution-session/src/startWorker.ts`).
- Several scores of one page may be pending at the same time, as `evaluateAsync` allows now, so that
  one worker can have many requests under way.
- Delete `evaluateIndependent` (context method, message, handler, and `scoreIndependent`). The main
  app is writing a new schedule, so ask first whether it calls this. The README of
  `evaluation-schedule` lists it too.
- Check that adding promise handling does not slow the synchronous hot path (for example, avoid
  unnecessary `await` on every evaluation).

**Files that matter:**

- `packages/environment/src/Environment.ts:13-39`
- `packages/evaluator/src/scoreExecutors.ts:36-63,70-130`
- `packages/evaluator/src/LocalEvaluator.ts:82-91` (unless removed by
  [261225-session-one-way-to-run](../closed/261225-session-one-way-to-run.md))
- `packages/worker-evaluator/src/WorkerEvaluator.ts:116-126`, `actions.ts:8-16,53-56`,
  `registerEvaluator.ts:73-80`
- Tests in `evaluator`, `worker-evaluator`, and `dataset-environment`

## Done when

- [ ] `Environment` exposes only `evaluate`, `evaluateGroup?`, and `evaluateBatch?`, each able to
      return a value or a promise, with no `isAsync` flag.
- [ ] `evaluateIndependent` and its message/handler/scoring code are removed.
- [ ] A test runs a session with a task that returns promises, and a worker whose environment is
      made asynchronously. The same seed gives the same run as the synchronous version of that task.
- [ ] Benchmarks or a timing check confirm the synchronous path has not regressed.
- [ ] The main app is notified before release to remove `isAsync` from its environments.
- [ ] [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md) passes.

## Log

- 2026-12-25: filed from the package review.
- 2026-12-25: the owner has no async task today and wants to keep the possibility open.
