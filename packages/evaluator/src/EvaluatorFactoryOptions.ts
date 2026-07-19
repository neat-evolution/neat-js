import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RuntimeConfig } from './RuntimeConfig.js'
import type { AnyGenome } from './types.js'

export interface EvaluatorFactoryOptions<G extends AnyGenome = AnyGenome> {
  runtimeConfig?: RuntimeConfig
  schedule?: EvaluationSchedule<G>
  telemetry?: MetricSink

  /** @deprecated Local evaluation is now a supported transactional backend. */
  unsafeLocalEvaluation?: boolean
}
