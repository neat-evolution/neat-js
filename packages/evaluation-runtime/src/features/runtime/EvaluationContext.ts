import type {
  RedevelopedExecutorCandidate,
  StaticExecutor,
} from '@neat-evolution/executor'
import type { BaseEvaluationContext } from './EnvironmentRuntimeOptions.js'

/** Transport-neutral lifecycle available during one task evaluation. */
export interface EvaluationContext extends BaseEvaluationContext {
  /** Stage Lamarckian writeback for an executor. The evaluator captures it after finalizers.
   *  Multiple calls for the same executor are idempotent (Set semantics).
   *  The generation transaction applies it only after full result validation. */
  scheduleWriteback(executor: StaticExecutor): void

  /** Register end-of-evaluation work that must run before Lamarckian writeback. */
  scheduleEvaluationFinalizer(
    executor: StaticExecutor,
    callback: () => void | Promise<void>
  ): void

  /** Freeze a direct learner or fully redevelop an indirect learned candidate. */
  createRedevelopedCandidate(
    executor: StaticExecutor
  ): RedevelopedExecutorCandidate

  /** Bind the online and final scores to the executor's redeveloped candidate. */
  recordLearningPhaseScores(
    executor: StaticExecutor,
    scores: LearningPhaseScores
  ): void

  /** Register a callback fired after finalizers and writeback capture. */
  onFitness(executor: StaticExecutor, callback: (fitness: number) => void): void

  /** Record one structured-cloneable telemetry value for an executor. */
  recordTelemetry(
    executor: StaticExecutor,
    metric: string,
    value: unknown
  ): void

  /** Map of executor → genomeEntry. Populated by the evaluator infrastructure.
   *  Used by the engine for writeback correlation. Available to factories for lookup. */
  executorMap: ReadonlyMap<StaticExecutor, unknown>
}

export interface LearningPhaseScores {
  onlineAdaptationScore: number
  learnedFixedTopologyScore?: number
  redevelopedFinalScore: number
}
