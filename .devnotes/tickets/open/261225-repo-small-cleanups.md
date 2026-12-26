---
title: Small cleanups from the package review
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

Small, independent faults and dead code from the package review that need no owner decision and do
not warrant their own tickets. Items already tracked by existing open tickets are linked below
instead of repeated here.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 1).

**Already tracked elsewhere (not repeated in this checklist):**

- Schedule paging helpers from `worker-runtime` and `scoreIndependently` helper:
  [261225-session-schedule-page-size](261225-session-schedule-page-size.md)
- Large files (`CoreGenome.ts`, `Connections.ts`, `Population.ts`,
  `des-hyperneat/src/createPhenotype.ts`):
  [261225-repo-large-files](261225-repo-large-files.md)
- `core` benchmarks importing `@neat-evolution/neat`:
  [261225-algorithms-core-benchmarks](261225-algorithms-core-benchmarks.md)

## Done when

- [ ] `loadDataset` (`packages/dataset-environment/src/loadDataset.ts:123-125`) preserves the
      underlying error as `cause` instead of replacing every error with one message.
- [ ] The point-to-id index duplicated three times
      (`packages/hyperneat/src/substrate/createSubstrate.ts:10-32`,
      `packages/es-hyperneat/src/createPhenotype.ts:50-67`,
      `packages/des-hyperneat/src/createPhenotype.ts:63-82`) is consolidated into one helper
      exported from `hyperneat`.
- [ ] Dead `createSubstrate` (`packages/hyperneat/src/substrate/createSubstrate.ts:34-92`, no
      caller found) is removed.
- [ ] Algorithm naming mismatch is reconciled: `evolution-session/src/algorithms.ts` uses `'NEAT'`
      while saved champions use `'neat'` (`packages/neat/src/NEATAlgorithm.ts:13-14`). Coordinate
      with the main app if saved app data uses `'NEAT'` keys.
- [ ] Unused `worker-runtime` options (drain mode, `callTimeoutMs`, `AbortSignal` on calls,
      `Dispatcher.send`, `removeMessageHandler`) and the `worker-evaluator` memory report
      (`WorkerEvaluationPerformance.ts`, `readMemoryUsage.ts`, `registerEvaluator.ts:105-137`)
      are reviewed and removed if still unused (confirm the owner does not want the memory report
      for tuning page sizes).
- [ ] If drain mode stays: calls that were made before the workers reported ready are rejected at
      once, because `checkDrained` sees no busy worker
      (`packages/worker-runtime/src/WorkerPool.ts:465`).
- [x] `reportCacheStats` (`packages/es-hyperneat/src/search/findConnections.ts:16`) and its counters
      are removed. Their last user was a deleted profiler.
- [x] `packages/core/src/state/README.md` no longer describes removed code. Its subject is now in
      `packages/core/docs/innovation-numbers.md`.

## Log

- 2026-12-25: filed from the package review.
