---
title: Replace the five `createPopulation` copies with one helper in `evolution`
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Each algorithm package carries its own `createPopulation.ts`, a `createPopulation` method that
repeats it, and a run helper. 73–96% of the non-blank lines in each `createPopulation.ts` match
HyperNEAT's. These are the only source files in the algorithm packages that import `evolution` and
`evaluator` (three files per package). The copies also carried a bug that mutated the exported
defaults (being fixed separately now, with a test), which is one more reason for a single
`createPopulation`. Every algorithm also extends an empty `GenomeOptions = {}` and spreads
`defaultGenomeOptions = {}`, and HyperNEAT's and ES-HyperNEAT's contexts differ only in one
options type name.

Part of [01-package-organization](../../projects/01-package-organization/README.md) (step 4).
Depends on [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md). Coordinate with
[261225-session-one-way-to-run](../closed/261225-session-one-way-to-run.md) if deleting the run helpers in
the same pass.

**Target shape:**

- Add an optional `genomeShape?(task: InitConfig, options): InitConfig` hook on `Algorithm` in
  `core` (HyperNEAT/ES: `{ inputs: 4, outputs: 2 }`, currently written in 8 places; DES:
  `topologyInitConfig`; default: the task).
- Add one `createPopulation(algorithm, createReproducer, evaluator, { config, populationOptions,
  genomeOptions, saved })` in `evolution` that calls `createConfig`, copies `genomeOptions`, applies
  `genomeShape`, and returns `new Population(...)`.
- Remove `PopulationCreator`, `PopulationFactory`, the five `createPopulation.ts` files, the
  `createPopulation` method on each algorithm, per-algorithm `*Population`/`*ReproducerFactory`
  types, and the empty `GenomeOptions = {}` / `defaultGenomeOptions = {}`.
- Optionally factor a `cppnAlgorithm({ id, name, defaultOptions, createPhenotype })` helper in
  `cppn` so `hyperneat` and `es-hyperneat` drop their duplicate `Context`, `Algorithm`, and
  `createGenome` files.

**Files that matter:**

- `packages/core/src/Algorithm.ts`, `packages/core/src/genome/GenomeOptions.ts`
- `packages/evolution/src/PopulationCreator.ts` (and `PopulationFactory`)
- `packages/<alg>/src/createPopulation.ts`, `<Alg>Algorithm.ts`, `<Alg>Context.ts` (all five)
- `packages/evolution-session/src/EvolutionSession.ts` (caller; remove its `structuredClone`
  workaround once `createPopulation` copies options)
- `packages/demo/` and `docs/package-map.md`

## Done when

- [ ] One `createPopulation(algorithm, ...)` in `evolution` replaces the five per-algorithm copies,
      `PopulationCreator`, and `PopulationFactory`.
- [ ] No algorithm package imports `evolution` or `evaluator` in `src/` or `package.json`.
- [ ] Empty `GenomeOptions = {}` and `defaultGenomeOptions = {}` are removed.
- [ ] `docs/package-map.md` and `AGENTS.md` match, and
      [261225-algorithms-full-run-test](../closed/261225-algorithms-full-run-test.md) passes.

## Log

- 2026-12-25: filed from the package review.
