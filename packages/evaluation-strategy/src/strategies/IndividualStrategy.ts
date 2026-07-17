import type {
  AnyGenome,
  EvaluationResult,
  FitnessData,
  GenomeEntries,
} from '@neat-evolution/core'
import { toFitnessData } from '@neat-evolution/core'
import type { EvaluationStrategy } from '../EvaluationStrategy.js'
import type { ParentEvaluationContext } from '../ParentEvaluationContext.js'

export class IndividualStrategy<G extends AnyGenome = AnyGenome>
  implements EvaluationStrategy<G>
{
  async *evaluate(
    context: ParentEvaluationContext<G>,
    genomeEntries: GenomeEntries<G>
  ): AsyncIterable<FitnessData> {
    const promises: Array<Promise<EvaluationResult>> = []

    // process in parallel
    let organismIndex = 0
    for (const entry of genomeEntries) {
      const seed = context.rng.derive(`organism:${organismIndex}`).toSeed()
      const p = context.evaluateIndependent(entry, seed)
      promises.push(p)
      organismIndex++
    }

    try {
      // yield sequentially
      for (const promise of promises) {
        yield toFitnessData(await promise)
      }
    } finally {
      // An early consumer return cannot cancel in-flight worker requests yet.
      // Observe every promise so late failures never become unhandled and the
      // enclosing transaction can discard all staged outcomes together.
      await Promise.allSettled(promises)
    }
  }
}
