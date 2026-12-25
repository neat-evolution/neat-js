import type {
  AnyGenome,
  FitnessData,
  GenomeEntries,
} from '@neat-evolution/core'

import type { EvaluationSchedulerContext } from './EvaluationSchedulerContext.js'

/**
 * Defines a pluggable population evaluation schedule.
 * A schedule selects independent, paged, or semantic-group evaluation while
 * leaving execution to the evaluator backend.
 */
export interface EvaluationSchedule<G extends AnyGenome = AnyGenome> {
  /**
   * Evaluates a collection of genome entries and returns their fitness data.
   * The schedule determines the pattern of evaluation (e.g. independent, batch, tournament).
   * @param context Transport-neutral evaluation primitives and available parallelism.
   * @param genomeEntries An iterable collection of genome entries to be evaluated.
   * @returns An async iterable that yields fitness data for the evaluated genomes.
   */
  evaluate: (
    context: EvaluationSchedulerContext<G>,
    genomeEntries: GenomeEntries<G>
  ) => AsyncIterable<FitnessData>

  /**
   * State that has to outlive a stopped run, such as ratings. A session keeps it in the checkpoint,
   * so it must be plain data. Use `saveGenome` for genomes.
   */
  save?: (saveGenome: (genome: AnyGenome) => unknown) => unknown

  /** Take back what `save` returned. It replaces the current state. */
  restore?: (
    saved: unknown,
    loadGenome: (savedGenome: unknown) => AnyGenome
  ) => void
}
