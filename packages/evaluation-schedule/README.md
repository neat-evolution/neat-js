# @neat-evolution/evaluation-schedule

Decides which genomes are evaluated alone, in pages, or together in a group.

Most apps do not install this package directly:
[`@neat-evolution/evolution-session`](../evolution-session/README.md) uses
`IndependentEvaluationSchedule` by default. Install it when you need a shared seed across a
population, custom paging, or a custom schedule such as a tournament or rival match. It works in
Node and browsers.

## Install

Configure GitHub Packages first (see [Install](../../README.md#install)), then install the packages
used in the example:

```sh
npm install @neat-evolution/core @neat-evolution/environment @neat-evolution/evaluation-schedule @neat-evolution/evolution-session @neat-evolution/neat
```

## The default schedule

`IndependentEvaluationSchedule` groups genomes into pages, keeps at most `parallelism` pages in
flight, and yields results in input order.

```ts
import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'

const independent = new IndependentEvaluationSchedule({ pageSize: 4 })
const commonRandomNumbers = new IndependentEvaluationSchedule({
  seedMode: 'shared',
})
```

- `seedMode: 'per-organism'` (default) derives a separate seed for each organism from `context.rng`
  so stochastic evaluations stay isolated and independent of page size.
- `seedMode: 'shared'` gives every organism the same seed in a given generation for
  common-random-number experiments.

## Write your own schedule

`EvaluationSchedule` has one required method, `evaluate(context, entries)`, which returns an async
iterable of `FitnessData`. The `context` (`EvaluationSchedulerContext`) provides:

- `evaluateIndependent(entry, seed?)`: score one genome.
- `evaluateIndependentBatch(entries, seeds?)`: score a page of independent genomes.
- `evaluateGroup(entries, seed?)`: score participants together in one environment call (requires an
  [environment](../environment/README.md) that implements `evaluateGroup`).
- `parallelism`: available evaluation lanes.
- `rng`: deterministic random number generator for deriving evaluation seeds.
- `telemetry`: optional [`MetricSink`](../telemetry/README.md) for evaluation-level metrics.

In this example each network plays a match against the best network of the generation before. The
task scores two networks together:

```ts
// environment.ts
import type { Environment } from '@neat-evolution/environment'

const cases = [
  { input: [0, 0], expected: 0 },
  { input: [0, 1], expected: 1 },
  { input: [1, 0], expected: 1 },
  { input: [1, 1], expected: 0 },
]

/** Both players answer the same questions. The one that is closer to the answers scores above 0.5. */
export const environment: Environment<null> = {
  description: { inputs: 2, outputs: 1 },
  isAsync: false,
  toFactoryOptions: () => null,
  evaluate: () => {
    throw new Error('A match needs two networks')
  },
  evaluateGroup: (players) => {
    const [first = 0, second = 0] = players.map((player) => {
      let error = 0
      for (const { input, expected } of cases) {
        error += Math.abs((player.forward(input)[0] ?? 0) - expected)
      }
      return error / cases.length
    })
    return [0.5 + (second - first) / 2, 0.5 + (first - second) / 2]
  },
}
```

The schedule remembers the rival in a field, so it also has `save()` and `restore()`. The session
puts what `save()` returns into its checkpoint, and a continued run meets the same rival:

```ts
// PlayTheRival.ts
import { type AnyGenome, toFitnessData } from '@neat-evolution/core'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'

export class PlayTheRival implements EvaluationSchedule {
  private rival: AnyGenome | undefined

  async *evaluate(...[context, entries]: Parameters<EvaluationSchedule['evaluate']>) {
    let best = { fitness: -Infinity, genome: this.rival }
    for (const entry of entries) {
      const [species, organism, genome] = entry
      const [result] = await context.evaluateGroup(
        [entry, [-1, -1, this.rival ?? genome]],
        context.rng.derive(`match:${species}:${organism}`).toSeed()
      )
      if (result == null) throw new Error('A match has no result')
      if (result.fitness > best.fitness) best = { fitness: result.fitness, genome }
      yield toFitnessData(result)
    }
    this.rival = best.genome
  }

  save(saveGenome: (genome: AnyGenome) => unknown) {
    return this.rival == null ? null : saveGenome(this.rival)
  }

  restore(saved: unknown, loadGenome: (savedGenome: unknown) => AnyGenome) {
    this.rival = saved == null ? undefined : loadGenome(saved)
  }
}
```

The seed makes a match repeatable when the task draws random numbers from `context.rng`.

```ts
// main.ts
import { EvolutionSession } from '@neat-evolution/evolution-session'
import { NEATAlgorithm } from '@neat-evolution/neat'

import { environment } from './environment.ts'
import { PlayTheRival } from './PlayTheRival.ts'

const session = new EvolutionSession({
  algorithm: NEATAlgorithm,
  environment,
  schedule: new PlayTheRival(),
  onGeneration: ({ number, champion }) => console.log(number, champion.fitness),
})
await session.evolve({ generations: 5 })
```

This plays one match at a time. To use several workers, start up to `context.parallelism` matches
before waiting for the first.

## Saving schedule state

- `save(saveGenome)` runs once when the session is made and then after each generation. Return plain
  data that can be cloned, and pass every genome through `saveGenome`.
- `restore(saved, loadGenome)` runs at the start of `evolve()` with what `save()` returned last, or
  with what the checkpoint holds. Replace the state of the schedule with it, also when it is empty.

## License

MIT. See [LICENSE](../../LICENSE).
