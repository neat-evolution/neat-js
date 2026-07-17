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
import {
  IndependentEvaluationSchedule,
  type EvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'

const independent = new IndependentEvaluationSchedule({ pageSize: 4 })
const commonRandomNumbers = new IndependentEvaluationSchedule({
  seedMode: 'shared',
})

const matches: EvaluationSchedule = {
  async *evaluate(context, entries) {
    const results = await context.evaluateGroup(Array.from(entries))
    for (const result of results) yield toFitnessData(result)
  },
}
```
