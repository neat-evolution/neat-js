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
    seed?: string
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

`IndividualStrategy` starts one independent evaluation per genome in parallel
and yields results in population input order. It is the default for local and
worker evaluators.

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
mode. It must not produce multiple Lamarckian writebacks for that genome in one
generation because current writeback payloads are not mergeable.

## License

MIT. See [LICENSE](../../LICENSE).
