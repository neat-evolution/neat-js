# @neat-evolution/evaluator

Defines the evaluation transaction contract and provides `LocalEvaluator` for in-thread scoring.

Install this package only when you run the plain loop (`evaluate` and `evolve` by hand) without
[`evolution-session`](../evolution-session/README.md), or when you implement a custom evaluator.
`evolution-session` runs [`WorkerEvaluator`](../worker-evaluator/README.md) over an inline worker
even without `createWorker`, so it never uses `LocalEvaluator`.

## Install

```sh
npm install @neat-evolution/evaluator @neat-evolution/evolution @neat-evolution/neat @neat-evolution/evaluation-schedule @neat-evolution/utils
```

Configure the `@neat-evolution` registry first; see [Install](../../README.md#install).

## Example

```ts
import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import { LocalEvaluator } from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultPopulationOptions,
  evolve,
} from '@neat-evolution/evolution'
import { NEATAlgorithm } from '@neat-evolution/neat'
import { createRNG } from '@neat-evolution/utils'

import { createEnvironment } from './environment.ts'

const population = NEATAlgorithm.createPopulation(
  createReproducer,
  new LocalEvaluator(NEATAlgorithm, createEnvironment(), {
    schedule: new IndependentEvaluationSchedule({ pageSize: 4 }),
  }),
  undefined,
  { ...defaultPopulationOptions, populationSize: 50 },
  { ...NEATAlgorithm.defaultOptions }
)

const best = await evolve(population, {
  generations: 5,
  rng: createRNG('facts'),
  logInterval: 0,
})
console.log('plain loop', best?.fitness) // plain loop 0.7499689379899986
```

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

## Schedules, telemetry, and shared scoring

- `LocalEvaluator` defaults to `IndependentEvaluationSchedule` with `parallelism: 1`. Pass a
  custom `schedule` or `createExecutor` in the options object when needed.
- `getTelemetry(genome)` returns what the task last recorded for that genome with `recordTelemetry`.
  New records replace the old ones at `commit()`.
- `scoreIndependent`, `scoreIndependentBatch`, and `scoreGroup` are shared with workers so local
  and worker scoring cannot drift. Use `evaluateGroup` (or `evaluateGroupAsync` when `isAsync` is
  set) for a match.

## License

MIT. See [LICENSE](../../LICENSE).
