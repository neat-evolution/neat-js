# @neat-evolution/worker-evaluator

Scores a population in workers with `WorkerEvaluator` and `registerEvaluator`.

An app does not install this package. [`evolution-session`](../evolution-session/README.md) sets
up both sides for you, including inline mode when `createWorker` is omitted. See
[`packages/evolution-session/src/startWorker.ts`](../evolution-session/src/startWorker.ts) and
[`packages/evolution-session/src/EvolutionSession.ts`](../evolution-session/src/EvolutionSession.ts)
for the real wiring.

## How it works

- **Requests.** Workers handle one genome (`requestEvaluateGenome`), a page of independent genomes
  (`requestEvaluateIndependentBatch`), and a group (`requestEvaluateGroup`).
- **Serialization.** Genomes cross the worker boundary as `toFactoryOptions()` data. Each worker
  rebuilds the genome, its phenotype (the runnable network), and its executor.
- **Transactions and drift.** `WorkerEvaluator` uses the same transaction and accumulator classes
  as [`LocalEvaluator`](../evaluator/README.md), and workers reuse `scoreIndependentBatch` and
  `scoreGroup` so local and worker scoring cannot drift.
- **Parallelism.** With the default schedule, results match `LocalEvaluator`. A custom schedule
  that reads `context.parallelism` sees `1` in `LocalEvaluator` and the dispatcher's `threadCount`
  here.
- **Metrics and performance.** Worker metrics are batched and sent without waiting
  (`recordMetrics`). Pass `telemetry` to `WorkerEvaluator` and `telemetry.toJSON()` as `metrics`
  to `registerEvaluator`. `getLastPerformanceSummary()` reports timing and memory for independent
  pages after commit; memory is `0` in browsers.
- **Ownership.** Whoever creates the [`Dispatcher`](../worker-runtime/README.md) closes it. The
  same dispatcher can be shared with [`worker-reproducer`](../worker-reproducer/README.md).

Workers receive live objects (algorithm, environment), never module paths, so bundlers can analyze
imports cleanly.

## License

MIT. See [LICENSE](../../LICENSE).
