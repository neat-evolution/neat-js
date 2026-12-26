---
title: Remove duplicate profiling tooling from `demo`
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

`packages/demo` holds roughly 7,340 lines: ~420 of examples, ~2,400 of acceptance checks, and
~4,460 of profiling tooling. The profiling code is written twice: two CPU-profile analysers
(`packages/demo/src/features/profile/index.ts:380` and
`packages/demo/scripts/analyze-profile.js:134`) and two profile targets (`profile-target.js` and
`perf-compare-target.js`, with 129 identical lines in order). `diagnose-des` (239 lines) is a
finished investigation that is not in the README. Real usage examples already live in `examples/`.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 7).
Check overlap with
[261225-repo-large-files](261225-repo-large-files.md) (which notes profiling scripts in
`packages/demo`) before splitting any script that might simply be deleted here.

**Files that matter:**

- `packages/demo/src/features/profile/` (842 lines)
- `packages/demo/scripts/analyze-profile.js`, `profile.js`, `profile-target.js`,
  `perf-compare-target.js` (and related untyped scripts)
- `packages/demo/src/features/diagnose-des/` (239 lines)
- `packages/demo/README.md`

## Done when

- [x] One CPU profiler and one analyser are left: `profile` stays, `profile:des` is deleted.
- [x] `diagnose-des` is deleted.
- [ ] `perf-compare-target.js` is folded into `profile-target.js`.
- [ ] `packages/demo/README.md` points newcomers to `examples/` for real usage examples.
- [ ] Remaining profiling smoke tests and `yarn test` pass.

## Log

- 2026-12-25: filed from the package review.
- 2026-12-25: the owner left the choice to the review. Both profilers ran the same ES-HyperNEAT job
  with four workers. `profile:des` profiled the main thread only and named message passing;
  `profile` read the workers' profiles and named the substrate search. Deleted `profile:des` and
  `diagnose-des`, 1,081 lines. `profile:des` could also record allocations (`--heap`) and fix the
  seed; `profile` cannot yet. Left: the two profile targets. `profile:compare:worktree` runs each
  checkout's own copy of `perf-compare-target.js`, so older checkouts need that file name.
