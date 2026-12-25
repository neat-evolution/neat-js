# Open work

In rough order. Each item was checked against the code when it was written.

## Before the next release

- **Rewrite the change files.** Of the 23 in `change/`, 20 announce learning features that were
  removed, and three name packages that no longer exist (`evaluation-strategy`, `evolution-manager`,
  `execution-manager`). Breaking changes need describing instead.
- **Turn the release check back on.** `check:beachball` and `check:beachball:local` in
  `package.json` are set to `true`, the shell command that always succeeds. Pull requests pass
  whatever their change files say.
- **Fix the release helper script.** `.claude/skills/neat-publish/scripts/merge-and-release.js`
  merges and then waits for a release that no longer starts by itself.

## Make `evolution-session` simple to use in an app

It should take a task and an algorithm and just run. Today:

- **Independent evaluation in workers calls `process.memoryUsage()`**
  (`worker-evaluator/src/worker/handleEvaluateIndependentBatch.ts`). Browsers have no `process`, so
  the default schedule fails there unless a bundler supplies one. No test runs in a real browser.
- **Workers are the only backend.** A small run, a test or a page that cannot start workers has no
  option. `LocalEvaluator` and the local reproducer already exist, so this is mostly wiring.
- **A task must be a module that a worker can import.** With a local backend, an app could pass the
  task object directly.
- **All five algorithms are always imported**, even if the app uses one. Let the app pass in the
  algorithm it wants, and move the built-in list to a separate entry point.
- **A bundled browser app must supply two worker script URLs.** Document a working Vite setup, or
  provide entry points that bundlers understand.

Done when a small browser example runs one algorithm, shows progress, stops, and resumes from a saved
checkpoint.

## Protect behaviour

- **Add a full-run regression test.** Fixed seeds, all five algorithms, compared with stored results.
  Existing tests compare one reproduction step, not a whole run.
- **Mark the version of saved genomes.** Session checkpoints have a version number, but exported
  genomes and populations do not. The [Gaussian change](decisions/gaussian-formula.md) shows why it
  matters.
- **Give `worker-reproducer` its own tests.** Only `evolution-session` tests cover it now.

## Show what the indirect algorithms are for

The maintained demos are Iris and CartPole, with four inputs each. Neither has the spatial layout that
HyperNEAT and its variants are meant to use, so the demos cannot show whether they are worth their
cost. Add a small task with real geometry and compare against NEAT at equal computing time.

## Smaller items

- `packages/demo/scripts/perf-compare-target.js` passes a schedule in an old format, so
  `profile:compare:worktree` fails.
- Benchmarks in `core/test` import `@neat-evolution/neat`, which `core` does not declare. Move them
  to a package that can.
- `evaluation-schedule` depends on `worker-runtime` only for page sizes. Moving those two functions
  would remove the dependency.
- `CoreLink._resetData` and `CoreLink.release` are unused.

## Not planned

Gradient learning and reinforcement learning. The conditions for looking again are in
[lifetime-learning.md](decisions/lifetime-learning.md).
