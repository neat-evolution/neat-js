---
title: Upgrade quick-lru to 8
status: parked
track: repo
created: 2026-12-25
updated: 2026-12-25
---

`@neat-evolution/evolution` uses `quick-lru` at run time. Version 8.0.0 needs Node 22
(`engines.node: >=22`), and the published packages promise `>=20`. It stays on 7.

Version 8 also changes the order of `keys()`, `values()` and iteration (oldest first), and throws for
an invalid `maxSize` or `maxAge`. Check what `Population.extinctSpecies` relies on when upgrading.

Reopen: when the packages stop supporting Node 20.

## Done when

- [ ] `engines.node` in the packages is `>=22` or higher, and `quick-lru` is on 8.
- [ ] The CommonJS build of `evolution` still loads.

## Log

- 2026-12-25: filed during a dependency upgrade.
