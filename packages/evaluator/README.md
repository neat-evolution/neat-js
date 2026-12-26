# @neat-evolution/evaluator

Defines how a population gets its scores: all of them, or none.

An app does not install this package. [`evolution-session`](../evolution-session/README.md) scores with
[`WorkerEvaluator`](../worker-evaluator/README.md), in workers or in the calling thread. Read on when you
write an evaluator of your own or work on this library.

## What a failed score does to a generation

`evaluator.evaluate(entries, rng)` returns an `EvaluationTransaction`, a single-use
`AsyncIterable<FitnessData>` with states `open`, `ready`, `committed`, and `aborted`.

1. Iterating yields `[speciesIndex, organismIndex, fitness]` entries. Finishing the loop moves the
   state from `open` to `ready`.
2. Calling `commit()` moves the state to `committed` and publishes staged telemetry.
3. Calling `abort()`, throwing while iterating, or breaking out early aborts the transaction and
   discards staged telemetry.

Every score must be finite, and the score count must match the entries. When a task throws, returns
`NaN` or `Infinity`, or omits or duplicates an organism, `Population.evaluate()` aborts the
transaction before updating any organism's fitness. A failed run leaves the generation untouched and
keeps the previous committed telemetry in place.

Direct callers of `evaluator.evaluate()` must follow the same protocol: consume the whole
iterable, validate the results, call `commit()` on success, and call `abort()` in the catch path.

## What an evaluator is built from

- `Evaluator` is the interface: the `environment`, `evaluate()`, and optionally `getTelemetry(genome)`,
  which returns what the task last recorded for that genome with `recordTelemetry`. New records replace
  the old ones at `commit()`.
- `createEvaluationTransaction` turns an async generator of scores into a transaction, and
  `EvaluationAccumulator` holds outcomes and telemetry until the commit.
- `scoreIndependent`, `scoreIndependentBatch`, and `scoreGroup` run the task on one network, on several
  unrelated ones, or on the players of a match. They call the async methods of the environment when
  `isAsync` is set.

## License

MIT. See [LICENSE](../../LICENSE).
