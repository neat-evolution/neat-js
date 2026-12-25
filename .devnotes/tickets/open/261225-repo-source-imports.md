---
title: Let packages import each other's source
status: open
track: repo
created: 2026-12-25
updated: 2026-12-25
---

Packages import each other's `dist/`, so `yarn check`, `yarn lint` and `yarn test` build first, and
`pack.config.ts` lists by hand what each build reads. If packages used each other's source inside
this repository, checks would need no build. Published packages must still point at `dist/`.

What is in the way:

- Workers find their script by a URL that ends in `.js`, next to the file that starts them
  (`WorkerEvaluator.ts` and `WorkerReproducer.ts`). In the source that file is `.ts`.
- In Node, workers import packages by name while running. Node can run TypeScript source only when
  removing the types is enough. Fourteen places in 13 files use syntax that needs more than that,
  mostly enums.
- `scripts/check-package-exports.mjs` and the release read `dist/`.

An early trial of this change broke many `evolution-session` tests, so start with the workers.

## Done when

- [ ] `yarn check` and `yarn test` pass on a fresh clone with no `dist/` folders.
- [ ] `yarn check:package-exports` still passes on the built packages.

## Log

- 2026-12-25: filed. Left out of the move to Vite+ on purpose, to keep that change small.
