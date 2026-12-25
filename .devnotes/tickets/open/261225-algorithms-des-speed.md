---
title: DES-HyperNEAT needs far more time than the others
status: open
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Processor time for 20 generations of 100 networks on XOR, median, with the default settings:

| Algorithm | Seconds |
| --- | --- |
| NEAT | 0.07 |
| CPPN | 0.06 |
| HyperNEAT | 0.23 |
| ES-HyperNEAT | 2.7 |
| DES-HyperNEAT | 59 |

Turning the removal of links and nodes on again does not help (61 and 68 seconds). Nobody has looked
for the cause yet. Each node and each link of a DES-HyperNEAT network has a small network of its own,
and a new population gets 100 mutations before its first score, so look at both.

It is too slow to compare its settings, so `docs/settings.md` says little about them.

## Done when

- [ ] A profile says where the time goes.
- [ ] The time is much lower, or a decision says why it cannot be.

## Log

- 2026-12-25: filed with the numbers. No work done.
