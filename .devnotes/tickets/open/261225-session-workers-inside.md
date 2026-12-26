---
title: Move `worker-evaluator` and `worker-reproducer` inside `evolution-session`
status: open
track: session
created: 2026-12-25
updated: 2026-12-25
---

Nothing uses `worker-evaluator` or `worker-reproducer` without `evolution-session`.
`packages/evolution-session/src/startWorker.ts` already composes both into one worker handler, and
`demo` gets the evaluator from a session (`packages/demo/src/features/iris/irisOracle.ts:177-181`).
The main app imports neither package. Keeping them separate adds two manifests, changelogs,
READMEs, and public message protocols to maintain.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 5). Starts
after [261225-session-one-way-to-run](../closed/261225-session-one-way-to-run.md) and the owner's word on
folding these packages, which is still open. Both packages are already published and will stay in
the registry at their last version, like `worker-threads`, `worker-pool`, `worker-actions`, and
`evaluation-strategy`.

Note: moving `worker-reproducer` inside `evolution-session` also avoids the import-layer tension
flagged in [261225-session-schedule-page-size](261225-session-schedule-page-size.md).

**Files that matter:**

- `packages/worker-evaluator/` (entire package ->
  `packages/evolution-session/src/worker/evaluator/`)
- `packages/worker-reproducer/` (entire package ->
  `packages/evolution-session/src/worker/reproducer/`)
- `packages/evolution-session/src/startWorker.ts`, `EvolutionSession.ts`, `package.json`
- `packages/demo/src/features/iris/irisOracle.ts:177-181` (only outside reader of
  `WorkerEvaluator`)
- `docs/package-map.md`, `AGENTS.md`, and a new decision record superseding the "either can be used
  alone" line in [0003-worker-runtime.md](../../../docs/decisions/0003-worker-runtime.md)

## Done when

- [ ] `worker-evaluator` and `worker-reproducer` live under
      `packages/evolution-session/src/worker/{evaluator,reproducer}/` without exporting their
      internal message protocols.
- [ ] Both old package folders are deleted and removed from workspace configs,
      `docs/package-map.md`, and `AGENTS.md`.
- [ ] A new decision record updates the "either can be used alone" statement in
      `docs/decisions/0003-worker-runtime.md`.
- [ ] [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md) and `yarn test` pass.

## Log

- 2026-12-25: filed from the package review.
