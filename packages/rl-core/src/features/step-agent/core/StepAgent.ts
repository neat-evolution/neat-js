import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import type {
  StepEpisodeInfo,
  StepEpisodeResult,
  StepOutcome,
} from './StepTypes.js'

/** Stateful policy lifecycle used by step-based evaluation environments. */
export interface StepAgent {
  act(observation: Float64Array): Float64Array
  completeStep(outcome: StepOutcome): void
  startEpisode(info: StepEpisodeInfo): void
  endEpisode(result: StepEpisodeResult): void
  /** Flush any eligible partial training data at the end of evaluation. */
  finalize(): void
  /** Create the learner's frozen inference policy around a redeveloped executor. */
  createFrozenAgent?(executor: StaticExecutor): StepAgent
}

/** Evaluation transaction capabilities available to a step-agent factory. */
export type StepAgentContext = PartialEvaluationContext
