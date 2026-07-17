import type { StaticExecutor } from '@neat-evolution/executor'
import type { EvaluationAgentFactory } from '../runtime/EvaluationAgentFactory.js'
import type { TrainingData } from './TrainingData.js'

export type { LearnerUpdateMetrics } from './LearnerUpdateMetrics.js'

export type TrainerFactoryOptions = Record<string, unknown>

export interface Trainer {
  train(data: TrainingData): void
}

export type TrainerFactory = EvaluationAgentFactory<
  Trainer,
  TrainerFactoryOptions,
  StaticExecutor
>
