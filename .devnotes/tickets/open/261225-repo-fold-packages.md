---
title: Fold `evaluation-runtime`, `logger`, and `ml-core` into their neighbours
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

Three small packages exist mainly to serve a single neighbour:

- **`evaluation-runtime` (78 lines):** `Environment` cannot be written without
  `PartialEvaluationContext` (`packages/environment/src/Environment.ts:2`), and the step agent
  (`StepAgent`/`createVanillaStepAgent`) has only one user (`demo`'s CartPole environment). Move
  `EvaluationContext` into `environment`, move the step agent into `demo` (or inline
  `executor.forward`), and delete the package. The main app imports the type in its two environment
  packages and must update those two imports.
- **`logger` (130 lines):** one source importer in the repo (`packages/evolution/src/logger.ts`),
  used for four kinds of printed lines in `evolve.ts`. Either delete it and have `evolve()` print
  with `console.log` when `logInterval > 0`, or wait for
  [261225-session-one-way-to-run](261225-session-one-way-to-run.md) to remove `evolve()` altogether.
- **`ml-core`:** activation functions are imported only by `executor` (3 files), and loss/metric
  functions only by `dataset-environment` (2 files). The main app does not import it. Training with
  gradients is parked with no date ([0006](../../../docs/decisions/0006-lifetime-learning.md)), so
  the reason to keep `ml-core` is weak (the project recommends folding all five). When folding,
  reconcile the reversed `binaryAccuracy` arguments and duplicate `mse`/`crossentropy`,
  `NumericVector`, and `finiteAt` between `ml-core` and `dataset-environment`.

All three are already published and stay in the registry at their last version, like
`worker-threads`, `worker-pool`, `worker-actions`, and `evaluation-strategy`.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 2).

**Files that matter:**

- `packages/evaluation-runtime/` -> `packages/environment/src/` and
  `packages/demo/src/features/cartpole/CartPoleEnvironment.ts:86`
- `packages/logger/` -> `packages/evolution/src/logger.ts`,
  `packages/evolution/src/evolve.ts:28,47,52,115`
- `packages/ml-core/` -> `packages/executor/src/` and `packages/dataset-environment/src/`
  (`accuracy.ts:42`, `error.ts:28-123`)
- `packages/environment/src/Environment.ts`, `packages/evaluator/`, `packages/dataset-environment/`
- `docs/package-map.md`, `AGENTS.md`

## Done when

- [ ] `evaluation-runtime` is deleted: `EvaluationContext` lives in `environment`, the step agent
      lives in `demo` (or is inlined), and the main app is notified to update its two imports.
- [ ] `logger` is deleted (either `evolve()` prints directly, or `evolve()` is already removed).
- [ ] The owner's word on each package is in the log.
- [ ] If `ml-core` is folded, activations move to `executor`,
      loss/metric functions move to `dataset-environment` with duplicate helpers and reversed
      `binaryAccuracy` arguments reconciled, and `ml-core` is deleted.
- [ ] `docs/package-map.md` and `AGENTS.md` match the remaining packages, and `yarn test` passes.

## Log

- 2026-12-25: filed from the package review.
- 2026-12-25: the owner leans towards yes, and wants to look further before deciding. The project
  page has the case for each package.
