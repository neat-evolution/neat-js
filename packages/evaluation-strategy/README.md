# @neat-evolution/evaluation-strategy

Pluggable schedules for deciding which genomes are evaluated independently,
through a vectorized independent call, or together in one semantic interaction.
Evaluators own execution, correlation, and transaction commit; strategies own
only orchestration and final fitness production.

## Evaluation context

`ParentEvaluationContext` exposes three deliberately separate operations:

```typescript
interface ParentEvaluationContext {
  evaluateIndependent(
    entry: GenomeEntry,
    seed?: string
  ): Promise<EvaluationResult>

  evaluateIndependentBatch(
    entries: GenomeEntry[],
    seeds?: string | readonly (string | undefined)[]
  ): Promise<EvaluationResult[]>

  evaluateGroup(
    entries: GenomeEntry[],
    seed?: string
  ): Promise<EvaluationResult[]>
}
```

- `evaluateIndependent` evaluates one isolated executor.
- `evaluateIndependentBatch` vectorizes isolated evaluations. Every executor
  receives a separate lifecycle context and cannot observe other entries.
- `evaluateGroup` performs one environment interaction for all participants and
  preserves position-correlated ownership. Use it for matches, tournaments,
  coevolution, and other shared episodes.

Every operation returns `EvaluationResult`, including optional writeback and
telemetry. Enrichment is staged by the evaluator before the strategy receives
the result. Strategies yield the public `FitnessData` tuples used by Population.

## Default strategy

`IndividualStrategy` derives the canonical `organism:<index>` seed for every
entry, chooses a page size from the supplied entry count (a population, species,
or other subset) and available evaluator parallelism, keeps one page active per
evaluation lane, and yields pages and entries in population input order. It is
the default for local and worker evaluators.

The automatic heuristic targets two scheduling rounds per worker, capped at 16
entries per page. That leaves work available when one page is slower while
amortizing message, structured-clone, promise, and pool-acquisition overhead and
bounding worker-side executor/context construction. RNG streams and result
order do not depend on page size, worker count, or completion order. The pool
remains work-conserving: a worker that finishes a page receives the next FIFO
page immediately, retaining its hot environment/JIT state without static lane
imbalance. Only one request per lane is active, so a large population does not
materialize every serialized request in the pool queue. Unusually memory-heavy
workloads can still select an override:

```typescript
new IndividualStrategy({ pageSize: 4 })
```

## Custom strategy

```typescript
import { toFitnessData } from '@neat-evolution/core'
import type { EvaluationStrategy } from '@neat-evolution/evaluation-strategy'

export const matchStrategy: EvaluationStrategy = {
  async *evaluate(context, genomeEntries) {
    const entries = Array.from(genomeEntries)
    for (let index = 0; index < entries.length; index += 2) {
      const match = entries.slice(index, index + 2)
      const results = await context.evaluateGroup(match)
      for (const result of results) yield toFitnessData(result)
    }
  },
}
```

A strategy that evaluates one genome more than once may do so in Baldwinian
mode. It must not produce multiple Lamarckian updates for that genome in one
generation: each `GenomeUpdate` targets the same source revision and is an
exactly-once aggregate of one evaluation lifetime.

## License

MIT. See [LICENSE](../../LICENSE).
