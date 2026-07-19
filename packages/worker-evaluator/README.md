# @neat-evolution/worker-evaluator

Worker-backed evaluation for neat-js. `WorkerEvaluator` implements the same
correlated result and explicit transaction contract as `LocalEvaluator` while
moving phenotype execution and environment interaction to worker threads.

## Execution modes

The evaluator protocol has separate requests for:

- one independent genome;
- a vectorized independent batch with one lifecycle context per executor;
- one semantic group with a shared interaction context.

Every worker response contains position-correlated `EvaluationOutcome` values:
finite fitness plus an optional revisioned `GenomeUpdate` and telemetry. The parent
correlates outcomes to species and organism indexes, stages enrichment, and
returns `EvaluationResult` to the schedule.

Worker handlers never mutate inherited genomes. After a schedule finishes and
Population validates the complete fitness set, the parent transaction
preflights all algorithm-specific updates on clones, applies them exactly
once in population order, and publishes telemetry. Any worker, schedule,
validation, or commit failure aborts the transaction.

## Creating an evaluator

```typescript
import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createEvaluator } from '@neat-evolution/worker-evaluator'

const evaluator = createEvaluator(NEATAlgorithm, environmentConfig, {
  algorithmModuleSpecifier: '@neat-evolution/neat',
  taskModuleSpecifier: '@example/my-environment',
  executorModuleSpecifier: '@neat-evolution/executor/backprop',
  taskCount: populationSize,
  threadCount: 4,
  schedule: new IndependentEvaluationSchedule(),
})
```

Call `terminate()` when the evaluator is no longer needed.

`Population.evaluate()` consumes and commits evaluator transactions. A direct
caller must fully consume the transaction, validate its fitness results, and
then call `commit()` or `abort()` explicitly.

## Schedule context

Custom schedules use:

- `evaluateIndependent(entry, seed?)`
- `evaluateIndependentBatch(entries, seed?)`
- `evaluateGroup(entries, seed?)`

See `@neat-evolution/evaluation-schedule` for orchestration examples. Semantic
groups are not implemented as repeated independent environment calls.

Independent pages with an injected learner are memory-bounded: a worker
creates, evaluates, finalizes, and releases one executor before creating the
next page member. Vanilla pages retain vectorized environment evaluation.
`getLastPerformanceSummary()` reports both transported item count and maximum
live executors, along with phase totals, latency, utilization, heap, and
process-RSS observations.

## Lifecycle and telemetry

Inside a worker, finalizers, writeback scheduling, fitness callbacks, and
telemetry are keyed to an executor. Async finalizers complete before writeback
capture. `getTelemetry(genome)` exposes ordered records only from the latest
committed transaction; aborted telemetry never leaks.

## License

MIT. See [LICENSE](../../LICENSE).
