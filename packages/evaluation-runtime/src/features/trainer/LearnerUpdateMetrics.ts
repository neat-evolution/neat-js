import type { OptimizerUpdateMetrics } from '@neat-evolution/optimizer'

export const LEARNER_UPDATE_METRICS_VERSION = 1 as const
export const LEARNER_UPDATE_METRIC = 'learner-update' as const
export const BACKPROP_LEARNER_SUMMARY_VERSION = 1 as const
export const BACKPROP_LEARNER_SUMMARY_TELEMETRY =
  'backprop-learner-summary' as const
export const PPO_LEARNER_SUMMARY_VERSION = 1 as const
export const PPO_LEARNER_SUMMARY_TELEMETRY = 'ppo-learner-summary' as const

export interface LearnerLossMetrics {
  total: number
  policy?: number
  value?: number
  entropy?: number
}

export interface PPOUpdateDiagnostics {
  approximateKL: number
  clipFraction: number
  explainedVariance: number
  clipRange: number
  valueClipRange?: number
  targetKL?: number
  targetKLEarlyStopCount: number
  epoch: number
  samplesPerSecond: number
  meanCurrentValue: number
  meanReturnTarget: number
}

export interface PPOTargetKLEarlyStopMetrics {
  version: 1
  learner: 'ppo'
  samples: number
  approximateKL: number
  targetKL: number
  epoch: number
  minibatch: number
}

export const PPO_TARGET_KL_EARLY_STOP_METRIC =
  'ppo-target-kl-early-stop' as const

export interface LearnerUpdateMetrics {
  version: typeof LEARNER_UPDATE_METRICS_VERSION
  learner: string
  samples: number
  loss?: LearnerLossMetrics
  ppo?: PPOUpdateDiagnostics
  optimizer: OptimizerUpdateMetrics
}

export interface BackpropLearnerSummary {
  version: typeof BACKPROP_LEARNER_SUMMARY_VERSION
  learner: 'supervised-backprop'
  updates: number
  samples: number
  totalLoss: number
  meanLoss: number
  updatedParameterCount: number
  elapsedMs: number
  fusedBatch: boolean
  retainedUpdateDetails: number
  zeroGradientUpdates: number
  zeroDisplacementUpdates: number
}

/** Bounded lifetime summary; per-minibatch details remain opt-in telemetry. */
export interface PPOLearnerSummary {
  version: typeof PPO_LEARNER_SUMMARY_VERSION
  learner: 'ppo'
  updatesEnabled: boolean
  updates: number
  samples: number
  updatedParameterCount: number
  firstOptimizerUpdateStep: number
  lastOptimizerUpdateStep: number
  meanTotalLoss: number
  meanPolicyLoss: number
  meanValueLoss: number
  meanEntropy: number
  meanApproximateKL: number
  meanClipFraction: number
  meanExplainedVariance: number
  targetKLEarlyStopCount: number
  elapsedMs: number
  retainedUpdateDetails: number
  zeroGradientUpdates: number
  zeroDisplacementUpdates: number
  rollouts: number
  maxConcurrentStreams: number
  trajectoriesCollected: number
  acceptedMinibatches: number
  rejectedMinibatches: number
  transitionsCollected: number
  actionCounts: number[]
  meanReward: number
  rewardStandardDeviation: number
  meanRawAdvantage: number
  rawAdvantageStandardDeviation: number
  meanNormalizedAdvantage: number
  normalizedAdvantageStandardDeviation: number
  meanOldValue: number
  meanNextValue: number
  meanReturnTarget: number
  meanCurrentValue: number
  importanceSampling?: PPOImportanceSamplingSummary
}

export interface PPOImportanceSamplingSummary {
  epochs: number
  meanEffectiveSampleSize: number
  minimumEffectiveSampleSize: number
  meanUniqueSelected: number
  maximumImportanceWeight: number
  meanImportanceWeight: number
  strata: Array<{
    key: string
    population: number
    selectedDraws: number
    uniqueSelected: number
  }>
}

export interface LearnerMetricMap {
  [LEARNER_UPDATE_METRIC]: LearnerUpdateMetrics
  [PPO_TARGET_KL_EARLY_STOP_METRIC]: PPOTargetKLEarlyStopMetrics
}
