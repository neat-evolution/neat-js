---
title: Collecting the links of a large network uses maps and sets
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

DES-HyperNEAT collects the links that it finds in a `Connections` graph (`packages/core/src/Connections.ts`),
prunes what leads nowhere, and sorts the rest. For networks of about 4,400 steps this takes about a
fifth of the time to build one. The search takes most of the rest
([261225-algorithms-des-speed](../closed/261225-algorithms-des-speed.md)).

`Connections` keeps a map of nodes, a set of node keys and a set of link keys, because genomes add and
remove single links. Here all links come at once, and the points already have consecutive numbers
(`getOrCreateNodePointId` in `packages/des-hyperneat/src/createPhenotype.ts`). Counting and following
links in flat arrays would do.

The order of the steps decides how sums are rounded. Keep it, and every seed gives the same networks as
before.

## Done when

- [ ] Building a large network is measurably faster, and the networks are the same.

## Log

- 2026-12-25: filed after the search got faster.
