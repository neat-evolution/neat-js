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
  /** Optional post-GAE proposal. Full rollout GAE and normalization stay uniform. */
  importanceSampling?: PPOImportanceSamplingConfig
}

export interface PPOImportanceSamplingStratumConfig {
  key: string
  targetMass: number
}

export interface PPOImportanceSamplingConfig {
  kind: 'stratified-with-replacement'
  strata: readonly PPOImportanceSamplingStratumConfig[]
  fallbackStratum: string
  /** Optional structured metadata path for worker-loaded learners. */
  stratumPath?: readonly string[]
}

export type PPOTargetKLEarlyStopCallback = (
  metrics: PPOTargetKLEarlyStopMetrics
) => void

export interface PPOStepAgentCallbacks {
  onUpdate?(metrics: LearnerUpdateMetrics): void
  onTargetKLEarlyStop?: PPOTargetKLEarlyStopCallback
  onRollout?(metrics: PPORolloutMetrics): void
  /** Read-only, post-GAE view of every transition before optimization. */
  onRolloutAnalysis?(analysis: PPORolloutAnalysis): void
  sampleStratum?(info: unknown): string
  onImportanceSampling?(metrics: PPOImportanceSamplingMetrics): void
  onMinibatchAccepted?(samples: number): void
}

export interface PPOImportanceSamplingStratumMetrics {
  key: string
  population: number
  targetMass: number
  proposalMass: number
  drawProbabilityPerMember: number
  inclusionProbabilityPerMember: number
  selectedDraws: number
  uniqueSelected: number
}

export interface PPOImportanceSamplingMetrics {
  version: 1
  kind: 'stratified-with-replacement'
  epoch: number
  population: number
  draws: number
  uniqueSelected: number
  effectiveSampleSize: number
  meanImportanceWeight: number
  maximumImportanceWeight: number
  strata: PPOImportanceSamplingStratumMetrics[]
}

export interface PPORolloutAnalysisSample {
  trajectoryIndex: number
  trajectoryStep: number
  info: unknown
  action: Float64Array
  actionProbabilities: Float64Array
  reward: number
  terminated: boolean
  truncated: boolean
  rawAdvantage: number
  normalizedAdvantage: number
  returnTarget: number
  oldValue: number
  nextValue: number
  policyEntropy: number
}

/** Diagnostic-only transition view. It cannot modify collection or training. */
export interface PPORolloutAnalysis {
  version: 1
  samples: readonly PPORolloutAnalysisSample[]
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
  importanceSampling?: PPOImportanceSamplingConfig
}
