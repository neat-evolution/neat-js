import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'
import type {
  EvaluationAgentFactory,
  EvaluationAgentOptions,
} from './EvaluationAgentFactory.js'
import type { EvaluationContext } from './EvaluationContext.js'

export interface EnvironmentRuntimeOptions<
  TAgentFactory = EvaluationAgentFactory<unknown>,
  TAgentOptions = EvaluationAgentOptions,
> {
  createAgent?: TAgentFactory
  agentOptions?: TAgentOptions
  [key: string]: unknown
}

/** Minimal evaluation context: just RNG + optional telemetry. Available everywhere. */
export interface BaseEvaluationContext {
  rng: RNG
  telemetry?: MetricSink
}

/**
 * Evaluation tasks always receive deterministic RNG. Lifecycle hooks are
 * optional so the same task can run with inference-only and trainable agents.
 */
export type PartialEvaluationContext = BaseEvaluationContext &
  Partial<Omit<EvaluationContext, keyof BaseEvaluationContext>>
