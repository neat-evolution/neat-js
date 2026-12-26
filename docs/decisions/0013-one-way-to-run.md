# 0013: One way to run an evolution

- Status: decided
- Date: 2026-12-25

**Decision:** `EvolutionSession` runs every evolution. A session without `createWorker` is the local run.
The plain loop is gone: `evolve()`, `createReproducer`, `LocalEvaluator`, and the functions `neat()`,
`cppn()`, `hyperneat()`, `eshyperneat()` and `deshyperneat()`.

This changes a part of [0004](0004-evaluation-schedules.md) and [0005](0005-telemetry.md).

## Why

There were two ways, and they disagreed:

- With the same seed they gave different networks, because each named its random streams differently.
- Two of the five functions returned the best network of the run, and three the best of the last
  generation.
- Scoring and breeding existed twice, once for the loop and once for workers.

No app used the plain loop. In this repository only tests did.

## What about its metrics?

`evolve()` recorded `generation` and `run-summary`. A session does not, because it already says the same
in one place: `onGeneration` receives the number, the champion, the best network, the species count and
the time, and `session.evolve()` returns why it stopped. For more, such as the size of each species,
`session.population` is there during `onGeneration`. Metrics are for what a task records.

## What it costs

A session does more work per generation, such as the data for a checkpoint. 60 generations of 150
networks on XOR took 348 ms in a session without workers and 120 ms in the plain loop (median of 6 runs),
which is about 4 ms per generation. A task that takes a few milliseconds hides the difference.
