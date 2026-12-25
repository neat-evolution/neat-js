---
title: Add a full-run regression test
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Fixed seeds, all five algorithms, compared with stored results. Existing tests compare one
reproduction step, not a whole run.

`docs/decisions/0001-seeded-randomness.md` describes a comparison of 82 full runs that was done by
hand. It is a good model for this test, but it is not in the repository. For DES-HyperNEAT it had to
sort two lists in the shared state first, because their order depends on which worker answers first.

## Done when

- [ ] `yarn test` runs each algorithm for several generations and compares it with stored results.
- [ ] It covers runs with and without workers.
- [ ] A small change to an algorithm on purpose makes it fail.

## Log

- 2026-12-25: filed from the old board.
