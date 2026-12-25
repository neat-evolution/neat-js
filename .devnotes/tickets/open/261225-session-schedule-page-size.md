---
title: Free `evaluation-schedule` from `worker-runtime`
status: open
track: session
created: 2026-12-25
updated: 2026-12-25
---

`evaluation-schedule` depends on `worker-runtime` only for page sizes: how many genomes are sent to a
worker at once. `IndependentEvaluationSchedule` imports two functions for that,
`chooseWorkerPageSize` and `createWorkerPages`. Moving those two functions would remove the
dependency, so a run without workers would not install the worker package.

## Done when

- [ ] `evaluation-schedule` does not depend on `worker-runtime`.
- [ ] The package table in `AGENTS.md`, `docs/package-map.md` and the last paragraph of
      `docs/decisions/0003-worker-runtime.md` agree with that.

## Log

- 2026-12-25: filed from the old board. The import is still there.
