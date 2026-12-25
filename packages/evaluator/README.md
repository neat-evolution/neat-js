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

```ts
// scoreAll.ts
import type { FitnessData, GenomeEntries } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type { RNG } from '@neat-evolution/utils'

export async function scoreAll(
  evaluator: Evaluator,
  entries: GenomeEntries,
  rng: RNG
): Promise<FitnessData[]> {
  const transaction = evaluator.evaluate(entries, rng)
  const results: FitnessData[] = []
  try {
    for await (const result of transaction) results.push(result)
    transaction.commit()
  } catch (error) {
    if (transaction.state !== 'committed') transaction.abort()
    throw error
  }
  return results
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

`LocalEvaluator` scores a population in the current thread. It uses the same
schedules, transactions and telemetry as `WorkerEvaluator`.

```ts
// local.ts
import { LocalEvaluator } from '@neat-evolution/evaluator'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { createEnvironment } from './environment.ts'

const evaluator = new LocalEvaluator(NEATAlgorithm, createEnvironment())
console.log(evaluator.environment.description)
```

The third argument takes a `schedule`. The [evolution README](../evolution/README.md) shows a whole
run with this evaluator.

Pass `createExecutor` to run networks with something other than
`@neat-evolution/executor`.

## Telemetry

`getTelemetry(genome)` returns the ordered telemetry records from the latest
successful transaction involving that genome. Each record includes the
evaluation and participant indexes. Uncommitted or aborted telemetry is never
visible, and an abort does not replace the last committed records.

## Exports

- `Evaluator`
- `EvaluationTransaction` and `createEvaluationTransaction`
- `EvaluationAccumulator`
- `LocalEvaluator` and `LocalEvaluatorOptions`
- `scoreIndependent`, `scoreIndependentBatch` and `scoreGroup`, which run an
  environment on executors and check its scores
- `GenomeEntry`, `GenomeEntries`, and correlated evaluation result types

## License

MIT. See [LICENSE](../../LICENSE).
