---
title: Upgrade jsdom to 31
status: parked
track: repo
created: 2026-12-25
updated: 2026-12-25
---

`jsdom` 30 and later need Node `^22.22.2 || ^24.15.0 || >=26`. `.node-version` is 24.11.1, so the
`worker-evaluator` tests stay on jsdom 29.1.1.

Reopen: when `.node-version` moves to 24.15 or later.

## Done when

- [ ] `worker-evaluator` uses the newest jsdom and its tests pass.

## Log

- 2026-12-25: filed during a dependency upgrade.
