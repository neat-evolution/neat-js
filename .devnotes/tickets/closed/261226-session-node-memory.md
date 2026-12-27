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

DES-HyperNEAT costs more. On a quick task in one thread (48 inputs, population 60, 120 generations) it
had 16% more instructions and used 249 MB instead of 332 MB. With `--max-semi-space-size=16` it was 4%
more and 283 MB.

## What changed

- The Node examples, the workers of the demo and the README of `evolution-session` have the option. The
  README explains `NODE_OPTIONS`, which saves most because it covers the main thread too.
- The library does not set it. The app writes `new Worker(…)`, because bundlers look for that line
  ([0008](../../../docs/decisions/0008-sessions-take-objects.md)), and only that line takes the limits.
  Changing V8 for the whole process from a package would also override limits that an app has set.

## What else was looked at

The same game and the same three trainings. None of it is worth new code in this library.

- **A page has no such option.** In Chromium 161 it took 700 to 900 MB with six workers and about
  500 MB with three. 20 seconds after the training stops it is down to 110 MB.
- **Less garbage does not keep a page small.** Only 20 to 50 KB survive a cleanup, and the space still
  grows, because V8 adds up what survived. Less garbage only makes it grow later.
- **The main thread** has 1% of the work: 21 of 2048 ms for each generation. Of that, sending
  the genomes takes 3 ms, the data of the checkpoint 0.5 ms, and its checksum 4 ms when an app reads it.
  After a cleanup the thread holds 9 MB.
- **Three processes with one thread each** took 412 MB together, and one process with three shared
  workers 342 MB, both with `NODE_OPTIONS`.

## Done when

- [x] Memory is measured for whole trainings, with and without the option.
- [x] Someone who copies an example gets the small workers.

## Log

- 2026-12-26: filed and measured. Completed.
- 2026-12-26: looked for other waste, and measured DES-HyperNEAT.
