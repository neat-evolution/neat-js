# 0005: Telemetry

- Status: decided. [0013](0013-one-way-to-run.md) removed the two metrics of `evolve()`, and the text output
- Date: 2026-07-19

**Decision:** `@neat-evolution/telemetry` carries metrics from the library to the application. It
does not calculate means, summaries or losses.

## Why

An earlier internal package, `stats`, held metric delivery, averages and loss functions together, so
anything that reported a value also depended on the maths. Delivery became `telemetry`, and
the loss functions moved to `ml-core`. The averages are gone: the application knows which
summary it wants. `stats` was never on `main`.

## How it works

The application passes a sink and names the metrics it wants. Code calls `sink.wants(name)` before
doing any extra work, so an unused metric costs very little. Workers buffer records and send them
in batches, 32 by default.

`evolve()` offers two metrics: `generation` after each generation, and `run-summary` at the end.
Tasks can record their own.

Text output is separate and goes through `@neat-evolution/logger`.

## Two paths, two guarantees

- `context.telemetry.record()` sends a value straight to the sink. It can arrive even if the
  generation later fails.
- `context.recordTelemetry()` attaches a value to one genome. It is kept only if the generation
  completes, and is read with `evaluator.getTelemetry(genome)`.

Use the first for progress and the second for facts about a genome that must match its fitness.

`yarn check:ml-vocabulary` stops the old `stats` name from coming back.
