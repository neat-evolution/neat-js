---
title: DES-HyperNEAT needs far more time than the others
status: closed
track: algorithms
created: 2026-12-25
updated: 2026-12-25
---

Processor time for 20 generations of 100 networks on XOR, median, with the default settings, when this
ticket was filed:

| Algorithm | Seconds |
| --- | --- |
| NEAT | 0.07 |
| CPPN | 0.06 |
| HyperNEAT | 0.23 |
| ES-HyperNEAT | 2.7 |
| DES-HyperNEAT | 59 |

**It was 17 seconds on the released version** (`ae063d12`, the same five seeds), so it got about 3.4
times slower. The code did not: its networks grew. In one run of 12 generations they had 627
connections instead of 65, for 3.6 times the processor time. On three seeds the median went up with
these commits:

| Commit | Seconds | Connections per network |
| --- | --- | --- |
| `03366bd8`, before the new defaults | 9 | 59 |
| `801ad921`, networks start connected | 12 | 64 |
| `6919aef8`, hidden nodes bend their input | 16 | 146 |
| `98e1ab66`, three species instead of eight | 23 | 315 |
| `a79cc1ba`, one species and no removal | 46 | not counted |

The larger networks are also better: the best score went from 0.75, where no run gets past what a
network without hidden nodes can do, to between 0.85 and 0.94. Turning the removal of links and
nodes on again does not help (61 and 68 seconds).

## What makes it faster now

The search for connections took over 80% of the time. For each point it reads the weights to a grid of
cells from a CPPN, 85 to 341 of them. It now does less work for the same result:

- **What depends on one end is not repeated.** 64% of the steps of a CPPN depend on only one of the two
  points. What depends on the cell is the same for every search with that CPPN, so it is calculated
  once. What depends on the point is one number for all cells (`WeightPainter`).
- **Layers that lead nowhere are skipped.** The searches back from the outputs come first, and they show
  which layers can lead to an output. In young networks almost a third of all searches went into the
  other layers, and pruning then removed what they found.
- **The search works on cell numbers** in flat arrays instead of a tree of objects
  (`ConnectionSearch`). It creates an object only for the links that it keeps.

| Building one network | Steps in it | Before | Now |
| --- | --- | --- | --- |
| DES-HyperNEAT, XOR, generation 6 | 583 | 17 ms | 4.1 ms |
| DES-HyperNEAT, XOR, generation 20 | 4,387 | 53 ms | 16 ms |
| DES-HyperNEAT, 18 inputs and 9 outputs | 3,109 | 51 ms | 15 ms |
| ES-HyperNEAT, XOR, generation 6 | 21 | 2.2 ms | 0.6 ms |

The networks are the same bit for bit. That was checked on these and on six other shapes, with bias,
separate inputs and inner layers in inputs and outputs. A test compares the search with the old one,
which is now in `packages/es-hyperneat/test/reference`.

Whole runs, 20 generations of 100 networks on XOR, old and new measured side by side on a busy machine.
Every seed ended with the same score in both:

| Algorithm | Before | Now |
| --- | --- | --- |
| DES-HyperNEAT, median of 5 seeds | 64 s | 22 s |
| DES-HyperNEAT, slowest of the 5 | 179 s | 58 s |
| ES-HyperNEAT, median of 9 seeds | 3.4 s | 1.4 s |

## What is left

The time grows with the size of the network: a network of 4,400 steps takes about 900 searches. No
function takes more than 14% now. The largest thing outside the search is the graph that collects the
links ([261225-algorithms-link-graph](../open/261225-algorithms-link-graph.md)).

## What does not count

Settings that make smaller networks are a choice for each experiment, so the defaults stay as they are.
A coarser grid (`initialSearchDepth: 3`, `maxSearchDepth: 4`) had the same scores on XOR and Iris over
12 seeds, and most runs were shorter. The size of the networks differs by ten times between seeds with
both grids.

## Done when

- [x] A profile says where the time goes.
- [x] The time is much lower, or a decision says why it cannot be.

## Log

- 2026-12-25: filed with the numbers. No work done.
- 2026-12-25: compared with the released version, commit by commit, and profiled. The defaults are
  as they were.
- 2026-12-25: made the search do less work for the same result. The defaults stay.
  Completed.
