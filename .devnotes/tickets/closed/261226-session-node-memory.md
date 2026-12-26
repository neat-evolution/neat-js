---
title: Smaller training processes in Node
status: closed
track: session
created: 2026-12-26
updated: 2026-12-26
---

A few trainings side by side in Node fill the memory of a laptop. Most of it is not data. V8 lets the
space for new objects of each thread grow to 128 MB, and a training makes garbage so fast that every
thread gets there within seconds. What is in use stays below 25 MB for each worker.

Measured with a game with 30 inputs on Node 24.11.1: three trainings with NEAT that share workers, one
process at a time on a busy machine. Peak memory of the process, and the instructions of the processor:

| Workers | Generations | Neither | `resourceLimits` for each worker | `NODE_OPTIONS` |
| --- | --- | --- | --- | --- |
| 3 | 300 | 868 MB | 461 MB, 4.3% more instructions | 356 MB, 4.6% more |
| 6 | 120 | 1387 MB | 720 MB, 4.4% more | 463 MB, 3.2% more |

`resourceLimits` was `{ maxYoungGenerationSizeMb: 12 }` and `NODE_OPTIONS` was
`--max-semi-space-size=4`. Both keep the space at 8 MB. The checkpoints of each row were equal to the
last bit. The other limits of a worker do not change: it may still use 4 GB in all. Time was not
compared, because other programs were busy.

## What changed

- The Node examples, the workers of the demo and the README of `evolution-session` have the option. The
  README explains `NODE_OPTIONS`, which saves most because it covers the main thread too.
- The library does not set it. The app writes `new Worker(…)`, because bundlers look for that line
  ([0008](../../../docs/decisions/0008-sessions-take-objects.md)), and only that line takes the limits.
  Changing V8 for the whole process from a package would also override limits that an app has set.

## Done when

- [x] Memory is measured for whole trainings, with and without the option.
- [x] Someone who copies an example gets the small workers.

## Log

- 2026-12-26: filed and measured. Completed.
