import type {
  LearnerUpdateMetrics,
  PPOTargetKLEarlyStopMetrics,
} from '@neat-evolution/evaluation-runtime'
import type { OptimizerConfig, OptimizerState } from '@neat-evolution/optimizer'
import type { ActorCriticTransition } from '../../actor-critic/types.js'
import type { RunningMeanVarianceState } from '../../normalization/RunningMeanVariance.js'
import type { DiscretePolicySpec } from '../../policy/DiscretePolicy.js'
import type { PPOLossTerms } from '../../policy-gradient/computePPOSample.js'
import type {
  ScalarSchedule,
  ScalarScheduleConfig,
} from '../../schedule/ScalarSchedule.js'
import type {
  TrajectoryBatchCollectorConfig,
  TrajectoryBatchCollectorState,
} from '../../trajectory/TrajectoryBatchCollector.js'
import type { StepAgent } from '../core/StepAgent.js'

export const PPO_LEARNER_STATE_VERSION = 2 as const
export const PPO_FROZEN_POLICY_STATE_VERSION = 1 as const

export interface PPONormalizationOptions {
  clip?: number
  epsilon?: number
}

export interface PPONormalizationConfig {
  observations?: PPONormalizationOptions
  rewards?: PPONormalizationOptions
}

export interface PPOStepAgentConfig {
  optimizer: OptimizerConfig
  /** Collect on-policy rollouts without applying gradients. Experimental control only. */
  updatesEnabled?: boolean
  policy: DiscretePolicySpec
  discountFactor: number
  clipRange: ScalarScheduleConfig
  entropyCoefficient: number
  valueLossCoefficient?: number
  valueClipRange?: ScalarScheduleConfig
  targetKL?: number
  gaeLambda?: number
  normalizeAdvantages?: boolean
  normalization?: PPONormalizationConfig
  minibatchSize: number
  epochs: number
  trajectoryConfig: TrajectoryBatchCollectorConfig
}

export type PPOTargetKLEarlyStopCallback = (
  metrics: PPOTargetKLEarlyStopMetrics
) => void

export interface PPOStepAgentCallbacks {
  onUpdate?(metrics: LearnerUpdateMetrics): void
  onTargetKLEarlyStop?: PPOTargetKLEarlyStopCallback
  onRollout?(metrics: PPORolloutMetrics): void
  onMinibatchAccepted?(samples: number): void
}

export interface PPONumericSummary {
  mean: number
  standardDeviation: number
  sum: number
  squaredSum: number
}

export interface PPORolloutMetrics {
  version: 1
  streamCount: number
  trajectoryLengths: number[]
  transitions: number
  actionCounts: number[]
  rewards: PPONumericSummary
  rawAdvantages: PPONumericSummary
  normalizedAdvantages: PPONumericSummary
  oldValues: PPONumericSummary
  nextValues: PPONumericSummary
  returnTargets: PPONumericSummary
}

export interface PPOLearnerState {
  version: typeof PPO_LEARNER_STATE_VERSION
  configSignature: string
  optimizer: OptimizerState
  collector: TrajectoryBatchCollectorState<ActorCriticTransition>
  randomDrawCount: number
  episodeActive: boolean
  finalized: boolean
  discountedRewardReturn: number
  targetKLEarlyStopCount: number
  pendingDiagnostics?: PPODiagnosticAccumulatorState
  observationMoments?: RunningMeanVarianceState
  rewardReturnMoments?: RunningMeanVarianceState
  pendingObservation?: {
    raw: Float64Array
    normalized: Float64Array
  }
}

export interface PPODiagnosticAccumulatorState {
  samples: number
  loss: PPOLossTerms
  approximateKL: number
  clipFraction: number
  explainedVariance: number
  clipRange: number
  valueClipRange?: number
  epoch: number
  currentValueSum: number
  returnTargetSum: number
}

export interface PPOStepAgent extends StepAgent {
  toJSON(): PPOLearnerState
  toFrozenPolicyState(): PPOFrozenPolicyState
}

export interface NormalizedNormalizationOptions {
  clip: number
  epsilon: number
}

/** Structured-cloneable inference contract retained after PPO adaptation. */
export interface PPOFrozenPolicyState {
  version: typeof PPO_FROZEN_POLICY_STATE_VERSION
  policy: DiscretePolicySpec
  observationNormalization?: NormalizedNormalizationOptions
  observationMoments?: RunningMeanVarianceState
}

export interface NormalizedPPOConfig {
  updatesEnabled: boolean
  policy: DiscretePolicySpec
  factorSizes: number[]
  policyOutputCount: number
  totalOutputCount: number
  discountFactor: number
  clipRange: ScalarSchedule
  entropyCoefficient: number
  valueLossCoefficient: number
  valueClipRange?: ScalarSchedule
  targetKL?: number
  gaeLambda: number
  normalizeAdvantages: boolean
  observationNormalization?: NormalizedNormalizationOptions
  rewardNormalization?: NormalizedNormalizationOptions
  minibatchSize: number
  epochs: number
  trajectoryConfig: TrajectoryBatchCollectorConfig
}
