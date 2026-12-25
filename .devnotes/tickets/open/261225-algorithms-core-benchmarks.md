---
title: "`core` benchmarks import a package that `core` does not declare"
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Four benchmarks in `packages/core/test` (`crossover`, `distance`, `mutation` and `phenotype`) and
`packages/core/scripts/profile-mutation.js` import `@neat-evolution/neat`, which `core` does not
declare. Declaring it would make a cycle, because `neat` depends on `core`. It works today only
because Yarn puts every package in one shared folder. Move them to a package that can declare it.

## Done when

- [ ] Nothing in `packages/core` imports `@neat-evolution/neat`.
- [ ] The benchmarks still run, and `packages/demo/docs/profiling.md` names their new place.

## Log

- 2026-12-25: filed from the old board. The script was not on the board.
