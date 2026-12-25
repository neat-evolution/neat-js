---
title: Collecting the links of a large network uses maps and sets
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

ES-HyperNEAT and DES-HyperNEAT collected the links that they found in a `Connections` graph
(`packages/core/src/Connections.ts`), pruned what leads nowhere, and sorted the rest. For networks of
about 4,400 steps this took about a fifth of the time to build one.

`Connections` keeps a map of nodes, a set of node keys and a set of link keys, because genomes add and
remove single links. Here all links come at once, and the points have consecutive numbers.

## What changed

- **`LinkCollector`** (`packages/es-hyperneat/src/LinkCollector.ts`) follows and counts the links in flat
  arrays. It keeps the order of the steps, because the order decides how sums are rounded. A test
  compares it with `Connections` on 300 random networks.
- **Each cell of the grid is looked up once** in `exploreSubstrate`, and not again for every link to it.
- **An output in the middle of a cell works now.** ES-HyperNEAT finds a link to it from both sides, and
  stopped with "cannot add existing connection". It has a test.

Milliseconds to build one DES-HyperNEAT network, measured in turns on a busy machine. The networks are
the same in all three:

| Network | Steps in it | At first | After [261225-algorithms-des-speed](261225-algorithms-des-speed.md) | Now |
| --- | --- | --- | --- | --- |
| XOR, generation 6 | 583 | 19 | 4.9 | 3.9 |
| XOR, generation 20 | 4,387 | 57 | 16 | 13 |
| 18 inputs and 9 outputs | 3,109 | 61 | 19 | 14 |

The small networks of ES-HyperNEAT take as long as before this step. Whole runs of DES-HyperNEAT
take 10 to 17% less (3 seeds), because mutating and scoring take time too.

The search is what is left: about 70% of the time, spread over many small steps.

## Known and left alone

A DES-HyperNEAT network counts nodes that no step uses: 30 of 82 in young networks, 39 of 188 after 15
generations. They are the points that the searches from the outputs find, added to the layer of the
output as well. The Rust original does the same. They cost a little memory and change no result, and
removing them would give every node another number.

## Done when

- [x] Building a large network is measurably faster, and the networks are the same.

## Log

- 2026-12-25: filed after the search got faster.
- 2026-12-25: done, with the same networks. Completed.
