# @neat-evolution/evaluator

Evaluation contracts and the supported in-process evaluator for neat-js.
Evaluators correlate fitness and telemetry, then stage them in an explicit
generation transaction.

## Public contract

`Evaluator.evaluate(genomeEntries, rng)` returns an `EvaluationTransaction`.
The transaction is a single-use `AsyncIterable<FitnessData>` with four states:
`open`, `ready`, `committed`, and `aborted`.

- Fully consuming the iterator makes it `ready`. Evaluation never mutates
  genomes.
- `commit()` publishes the staged telemetry.
- `abort()` discards it.
- An evaluation failure or early iterator return aborts automatically.
- A transaction cannot be iterated, committed, or aborted inconsistently.

`Population.evaluate()` owns this protocol for normal evolution: it validates a
complete, finite, duplicate-free set of fitness results before committing the
transaction and assigning organism fitness. Direct evaluator callers must make
the same explicit commit/abort decision.

```typescript
const transaction = evaluator.evaluate(genomeEntries, rng)
const fitness = []

try {
  for await (const result of transaction) fitness.push(result)
  validateCompleteGeneration(fitness)
  transaction.commit()
} catch (error) {
  if (transaction.state !== 'committed') transaction.abort()
  throw error
}
```

## Correlated evaluation

Low-level evaluation uses `EvaluationResult`:

```typescript
interface EvaluationResult {
  speciesIndex: number
  organismIndex: number
  fitness: number
  telemetry?: Readonly<Record<string, unknown>>
}
```

Schedules receive enriched results from their context and normally convert
them with `toFitnessData()`. The evaluator stages telemetry before returning a
result to the schedule, so a custom schedule cannot lose it by yielding only
fitness.

## Local evaluation

`LocalEvaluator` is the supported in-process implementation. It uses the same
schedule, lifecycle, result, transaction, and telemetry contracts as
`WorkerEvaluator`.

```typescript
import { LocalEvaluator } from '@neat-evolution/evaluator'

const evaluator = new LocalEvaluator(algorithm, environment, { schedule })
```

Set `runtimeConfig.executorModuleSpecifier` to load `createExecutor` from
another module. `createEvaluator()` constructs a `LocalEvaluator`.

## Telemetry

`getTelemetry(genome)` returns the ordered telemetry records from the latest
successful transaction involving that genome. Each record includes the
evaluation and participant indexes. Uncommitted or aborted telemetry is never
visible, and an abort does not replace the last committed records.

## Exports

- `Evaluator`, `EvaluatorFactoryOptions`, and `RuntimeConfig`
- `EvaluationTransaction` and `createEvaluationTransaction`
- `EvaluationAccumulator`
- `LocalEvaluator` and `createEvaluator`
- `GenomeEntry`, `GenomeEntries`, and correlated evaluation result types

## License

MIT. See [LICENSE](../../LICENSE).
