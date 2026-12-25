---
title: Most profiling commands fail
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Every profiling command in `packages/demo` stops with an error, except `profile:des`. The session
configuration changed and three scripts were not updated:

- `scripts/profile-target.js`, used by `profile`, `profile:baseline:*` and `profile:compare:*`, and
  `scripts/perf-compare-target.js`, used by `profile:compare:worktree`, pass a bare
  `IndependentEvaluationSchedule`. A session wants `{ kind: 'independent' }`, or
  `{ kind: 'custom', schedule }`. The error is
  `evaluation.schedule.kind must be "independent" or "custom"`.
- The same two scripts pass the thread and task counts in `evaluation.options`, which a session
  ignores. They belong in `evaluation.backend`. Fix this too, or the commands will run with the
  wrong number of threads and not say so.
- `scripts/worker-pipeline-experiment.js`, used by `profile:experiment:worker-pipeline`, imports
  functions such as `requestBreedOrganism` that `worker-reproducer` no longer exports.

`profile:des` runs, but by default it writes to `packages/.artifacts/`, not
`packages/demo/.artifacts/`. Its path goes up one folder too many.

These are plain JavaScript files, so the type check did not catch any of it.

## Done when

- [x] `profile`, a baseline and compare pair, and `profile:compare:worktree` finish, and use the
      thread count they are given.
- [x] The worker pipeline experiment works, or is deleted with its script.
- [x] A test or a type check fails when one of these scripts no longer fits the session options.
- [x] `packages/demo/docs/profiling.md` no longer says which commands are broken.

## Log

- 2026-12-25: filed. The old board said that `profile:compare:worktree` used an old schedule format.
  Running all the commands showed that the fault is wider.
- 2026-12-25: completed with the new `evolution-session`. The two target scripts use its options, and
  `packages/demo/test/profiler-scripts.test.ts` runs both. `worker-pipeline-experiment.js` is deleted:
  it timed calls that no longer exist. `profile:des` writes to `packages/demo/.artifacts/`.
