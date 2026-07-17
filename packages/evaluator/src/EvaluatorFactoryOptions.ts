import type { EvaluationStrategy } from '@neat-evolution/evaluation-strategy'
import type { StatsRecorder } from '@neat-evolution/stats'
import type { RuntimeConfig } from './RuntimeConfig.js'
import type { AnyGenome } from './types.js'

export interface EvaluatorFactoryOptions<G extends AnyGenome = AnyGenome> {
  runtimeConfig?: RuntimeConfig
  strategy?: EvaluationStrategy<G>
  stats?: StatsRecorder

  /** @deprecated Local evaluation is now a supported transactional backend. */
  unsafeLocalEvaluation?: boolean
}
