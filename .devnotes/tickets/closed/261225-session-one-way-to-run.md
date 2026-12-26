---
title: Remove the plain loop, so that there is one way to run an evolution
status: closed
track: session
created: 2026-12-25
updated: 2026-12-25
---

There are two ways to run an evolution, and they disagree. `evolution-session` stays, and the plain
loop goes (owner, 2026-12-25): `evolve()`, `createReproducer`, `LocalEvaluator`, and the five run
helpers `neat()`, `cppn()`, `hyperneat()`, `eshyperneat()` and `deshyperneat()`. That is about 550
lines without the five `createPopulation.ts` files, and about 830 with them. No app uses the plain
loop; in this repo only tests do.

Three disagreements were found during the review:

1. **Same seed, different networks:** NEAT on XOR differs across all 6 seeds tested because the two
   paths name their random streams differently (`packages/evolution/src/evolve.ts:57-63` uses
   `generation:0/start`, `evaluation`; `packages/evolution-session/src/EvolutionSession.ts:308-319`
   uses `start`, `initial-evaluation`, then `generation:n-2`).
2. **Different return value:** `hyperneat()`, `eshyperneat()`, and `deshyperneat()` return the best
   network of the last generation (`packages/hyperneat/src/hyperneat.ts:33-35`), while `neat()` and
   `cppn()` return the best of the run (`packages/neat/src/neat.ts:33`).
3. **Metrics:** only `evolve()` emits `generation` and `run-summary` metrics
   (`packages/evolution/src/evolve.ts:97-130`); the session's sink receives neither.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 5). Starts
after [261225-algorithms-full-run-test](../open/261225-algorithms-full-run-test.md).

**What it costs:** a session without `createWorker` is the local run, and it is slower on trivial
tasks. 60 generations of 150 networks on XOR take 348 ms (median of 6) against 120 ms, about 4 ms
per generation. Once a task takes a few milliseconds the difference stops mattering.

**What must not get lost:** the `generation` and `run-summary` metrics. Only `evolve()` sends them,
so the session has to start sending them, or a decision record says why not.

**Files that matter:**

- `packages/evolution/src/evolve.ts`, `EvolutionOptions.ts`, `createReproducer.ts`
- `packages/evaluator/src/LocalEvaluator.ts` (and `LocalEvaluator*.ts`)
- `packages/evolution-session/src/EvolutionSession.ts:251-257,304-325`
- `packages/<alg>/src/<alg>.ts` (the five run helpers)
- `packages/evaluator/README.md` (currently presents the plain loop)
- `docs/package-map.md`, `AGENTS.md`, and `docs/decisions/0008-sessions-take-objects.md`

## Done when

- [x] `evolve()`, `createReproducer`, `LocalEvaluator` and the five run helpers are deleted. Tests
      use `evolution-session` or a helper of their own.
- [x] A session sends `generation` and `run-summary` metrics, or a decision record says why not.
- [x] A decision record says why there is one way to run.
- [x] `docs/package-map.md`, `AGENTS.md` and the READMEs of `evolution` and `evaluator` match.
- [x] [261225-algorithms-full-run-test](../open/261225-algorithms-full-run-test.md) passes.

## Log

- 2026-12-25: filed from the package review.
- 2026-12-25: the owner decided for one way to run.
- 2026-12-25: done. The tests of `LocalEvaluator` now run against `WorkerEvaluator`, which had none of
  its own. Sessions do not send the two metrics, and
  [0013](../../../docs/decisions/0013-one-way-to-run.md) says why. `logger` has no user left; whether it
  goes is part of [261225-repo-fold-packages](../open/261225-repo-fold-packages.md). Completed.
