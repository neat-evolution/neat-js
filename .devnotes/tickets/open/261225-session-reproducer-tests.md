---
title: Give `worker-reproducer` its own tests
status: open
track: session
created: 2026-12-25
updated: 2026-12-25
---

`worker-reproducer` has no `test/` folder. Only `evolution-session` tests cover it, so a fault in
its messages or shutdown shows up in another package, or not at all.

## Done when

- [ ] `yarn test packages/worker-reproducer` runs tests for breeding, a failing worker and shutdown.
- [ ] `--passWithNoTests` is gone from the package's `test` script.

## Log

- 2026-12-25: filed from the old board.
