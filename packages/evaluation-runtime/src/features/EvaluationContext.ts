import type { StaticExecutor } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'

/** Minimal evaluation context: just RNG + optional telemetry. Available everywhere. */
export interface BaseEvaluationContext {
  rng: RNG
  telemetry?: MetricSink
}

/** Transport-neutral lifecycle available during one task evaluation. */
export interface EvaluationContext extends BaseEvaluationContext {
  /** Record one structured-cloneable telemetry value for an executor. */
  recordTelemetry(
    executor: StaticExecutor,
    metric: string,
    value: unknown
  ): void
}

/**
 * Evaluation tasks always receive deterministic RNG. Lifecycle hooks are
 * optional so the same task can run outside an evaluator.
 */
export type PartialEvaluationContext = BaseEvaluationContext &
  Partial<Omit<EvaluationContext, keyof BaseEvaluationContext>>
