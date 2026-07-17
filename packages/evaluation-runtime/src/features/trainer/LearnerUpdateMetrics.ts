import type { OptimizerUpdateMetrics } from '@neat-evolution/optimizer'

export const LEARNER_UPDATE_METRICS_VERSION = 1 as const
export const LEARNER_UPDATE_METRIC = 'learner-update' as const

export interface LearnerLossMetrics {
  total: number
  policy?: number
  value?: number
  entropy?: number
}

export interface LearnerUpdateMetrics {
  version: typeof LEARNER_UPDATE_METRICS_VERSION
  learner: string
  samples: number
  loss?: LearnerLossMetrics
  optimizer: OptimizerUpdateMetrics
}

export interface LearnerMetricMap {
  [LEARNER_UPDATE_METRIC]: LearnerUpdateMetrics
}
