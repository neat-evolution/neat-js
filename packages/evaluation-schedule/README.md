# @neat-evolution/evaluation-schedule

Population evaluation scheduling and semantic grouping.

`EvaluationSchedulerContext` exposes three separate operations:

- `evaluateIndependent` for one genome;
- `evaluateIndependentBatch` for a transport-efficient page whose members
  still have independent task lifecycles;
- `evaluateGroup` for one interaction such as a tournament match.

The context also exposes parallelism, RNG, and optional statistics. It does not
inherit worker RPC.

`IndependentEvaluationSchedule` is the default. It automatically chooses a
bounded page size from population size and evaluator parallelism, keeps a
bounded number of pages in flight, and yields results in stable input order.
Its default `per-organism` seed mode isolates stochastic evaluations. Use
`seedMode: 'shared'` for common-random-number experiments where every organism
in one population evaluation must receive the same generation seed.

```ts
import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'

const independent = new IndependentEvaluationSchedule({ pageSize: 4 })
const commonRandomNumbers = new IndependentEvaluationSchedule({
  seedMode: 'shared',
})
```

## Your own schedule

This one lets each genome play against the best genome of the generation before. It keeps that rival in
a field, so it also has `save()` and `restore()`, and a session makes the rival part of its checkpoint:

```ts
// PlayTheRival.ts
import { type AnyGenome, toFitnessData } from '@neat-evolution/core'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'

export class PlayTheRival implements EvaluationSchedule {
  private rival: AnyGenome | undefined

  async *evaluate(...[context, entries]: Parameters<EvaluationSchedule['evaluate']>) {
    let best = { fitness: -Infinity, genome: this.rival }
    for (const entry of entries) {
      const [, , genome] = entry
      const [result] = await context.evaluateGroup([
        entry,
        [-1, -1, this.rival ?? genome],
      ])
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

`save()` runs after each generation and must return plain data. `restore()` runs at the start of every
`evolve()`, also in a session that ran before, so it replaces the state and does not add to it.
