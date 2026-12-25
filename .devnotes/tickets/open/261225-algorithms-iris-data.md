---
title: The Iris demos fail on a fresh clone
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

`yarn demo`, and the `iris`, `compare`, `compare-hyperneat`, `diagnose-des` and `profile:des`
commands of `packages/demo`, read `packages/demo/generated/iris`. Git ignores that file, and a build
does not make it. Only `yarn test` or `node packages/demo/scripts/iris.js` does. On a fresh clone the
demos stop with `Unable to load dataset from file`.

The demo README now names the extra command. That is a workaround.

## Done when

- [ ] After `yarn` on a fresh clone, `yarn demo` works.
- [ ] The extra step is gone from `packages/demo/README.md` and `packages/demo/docs/profiling.md`.

## Log

- 2026-12-25: filed after removing the generated file and running the commands.
