import type {
  AnyGenome,
  EvaluationResult,
  GenomeEntry,
} from '@neat-evolution/core'
import type { StatsRecorder } from '@neat-evolution/stats'
import type { RNG } from '@neat-evolution/utils'
import type { DispatcherContext } from '@neat-evolution/worker-runtime'

export type IndependentEvaluationSeeds =
  | string
  | readonly (string | undefined)[]

export interface ParentEvaluationContext<G extends AnyGenome = AnyGenome>
  extends DispatcherContext {
  /** Available evaluation lanes used for automatic transport page sizing. */
  parallelism: number

  /**
   * Evaluates a single genome, 1-to-1.
   * (e.g., for a dataset)
   */
  evaluateIndependent: (
    genomeEntry: GenomeEntry<G>,
    seed?: string
  ) => Promise<EvaluationResult>

  /**
   * Vectorized optimization of independent evaluations. Each entry receives
   * its own lifecycle context and cannot observe the other entries.
   */
  evaluateIndependentBatch: (
    genomeEntries: Array<GenomeEntry<G>>,
    seeds?: IndependentEvaluationSeeds
  ) => Promise<EvaluationResult[]>

  /**
   * Evaluates a semantic group together in one environment call. This is used
   * for tournaments and other interactions between participants.
   */
  evaluateGroup: (
    genomeEntries: Array<GenomeEntry<G>>,
    seed?: string
  ) => Promise<EvaluationResult[]>

  /** Optional stats recorder for evaluation-level metrics. */
  stats?: StatsRecorder

  /** RNG for deriving per-organism evaluation seeds. */
  rng: RNG
}
