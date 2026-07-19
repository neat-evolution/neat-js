import type {
  OwnedGradient,
  OwnedParameterValue,
  ParameterId,
  ParameterOwnerId,
  ParameterRole,
} from '@neat-evolution/core'
import type {
  ConstantScalarSchedule,
  CosineDecayScalarSchedule,
  LinearScalarSchedule,
  ScalarSchedule,
  ScalarScheduleConfig,
} from '@neat-evolution/ml-core/schedule'

export const OPTIMIZER_STATE_VERSION = 2 as const
export const OPTIMIZER_METRICS_VERSION = 2 as const

export type GradientReduction = 'sum' | 'mean'

export type ConstantLearningRateSchedule = ConstantScalarSchedule
export type LinearLearningRateSchedule = LinearScalarSchedule
export type CosineDecayLearningRateSchedule = CosineDecayScalarSchedule
export type LearningRateSchedule = ScalarSchedule
export type LearningRateConfig = ScalarScheduleConfig

export interface OwnerOptimizerPolicy {
  ownerId: ParameterOwnerId
  frozen?: boolean
  learningRateScale?: number
  /** AdamW-only override of the optimizer-wide decay role selection. */
  weightDecayParameterRoles?: readonly ParameterRole[]
}

interface OptimizerConfigBase {
  learningRate: LearningRateConfig
  reduction?: GradientReduction
  accumulationSteps?: number
  clipGlobalNorm?: number
  ownerPolicies?: readonly OwnerOptimizerPolicy[]
}

export interface SGDOptimizerConfig extends OptimizerConfigBase {
  kind: 'sgd'
}

export interface AdamOptimizerConfig extends OptimizerConfigBase {
  kind: 'adam'
  beta1?: number
  beta2?: number
  epsilon?: number
}

export interface AdamWOptimizerConfig extends OptimizerConfigBase {
  kind: 'adamw'
  beta1?: number
  beta2?: number
  epsilon?: number
  /** Defaults to 0.004, matching the conventional AdamW default. */
  weightDecay?: number
  /** Defaults to weights only. */
  weightDecayParameterRoles?: readonly ParameterRole[]
}

export interface RMSpropOptimizerConfig extends OptimizerConfigBase {
  kind: 'rmsprop'
  /** Uncentered squared-gradient decay. Defaults to 0.9. */
  rho?: number
  epsilon?: number
}

export type OptimizerConfig =
  | SGDOptimizerConfig
  | AdamOptimizerConfig
  | AdamWOptimizerConfig
  | RMSpropOptimizerConfig

interface NormalizedOptimizerConfigBase {
  learningRate: LearningRateSchedule
  reduction: GradientReduction
  accumulationSteps: number
  ownerPolicies: OwnerOptimizerPolicy[]
  clipGlobalNorm?: number
}

export interface NormalizedSGDOptimizerConfig
  extends NormalizedOptimizerConfigBase {
  kind: 'sgd'
}

export interface NormalizedAdamOptimizerConfig
  extends NormalizedOptimizerConfigBase {
  kind: 'adam'
  beta1: number
  beta2: number
  epsilon: number
}

export interface NormalizedAdamWOptimizerConfig
  extends NormalizedOptimizerConfigBase {
  kind: 'adamw'
  beta1: number
  beta2: number
  epsilon: number
  weightDecay: number
  weightDecayParameterRoles: ParameterRole[]
}

export interface NormalizedRMSpropOptimizerConfig
  extends NormalizedOptimizerConfigBase {
  kind: 'rmsprop'
  rho: number
  epsilon: number
}

export type NormalizedOptimizerConfig =
  | NormalizedSGDOptimizerConfig
  | NormalizedAdamOptimizerConfig
  | NormalizedAdamWOptimizerConfig
  | NormalizedRMSpropOptimizerConfig

export interface OptimizerStateV1 {
  version: 1
  config: NormalizedSGDOptimizerConfig | NormalizedAdamOptimizerConfig
  updateStep: number
  accumulationCount: number
  contributionWeight: number
  parameterSetInitialized: boolean
  slots: OptimizerSlotState[]
}

export type RestorableOptimizerState = OptimizerState | OptimizerStateV1

export interface OptimizerSlotState {
  ownerId: ParameterOwnerId
  parameterId: ParameterId
  /**
   * Parameter-local Adam bias-correction age. Legacy states omit this and use
   * the optimizer-wide updateStep.
   */
  updateStep?: number
  accumulatedGradient: number
  firstMoment: number
  secondMoment: number
}

export interface OptimizerState {
  version: typeof OPTIMIZER_STATE_VERSION
  config: NormalizedOptimizerConfig
  updateStep: number
  accumulationCount: number
  contributionWeight: number
  parameterSetInitialized: boolean
  slots: OptimizerSlotState[]
}

export interface OptimizerUpdateMetrics {
  version: typeof OPTIMIZER_METRICS_VERSION
  optimizer: OptimizerConfig['kind']
  updateStep: number
  accumulationCount: number
  contributionWeight: number
  parameterCount: number
  updatedParameterCount: number
  gradientNorm: number
  clippedGradientNorm: number
  clipScale: number
  learningRate: number
  weightDecay?: {
    coefficient: number
    decayedParameterCount: number
  }
}

export interface OptimizerUpdateOptions {
  /** Number of samples represented by this already-reduced gradient set. */
  weight?: number
  /** Apply a partial accumulation without waiting for accumulationSteps. */
  flush?: boolean
}

/** Structural boundary implemented by TrainableExecutor. */
export interface OwnedGradientTarget {
  getOwnedParameters(): OwnedParameterValue[]
  getOwnedGradients(): OwnedGradient[]
  applyOwnedGradients(gradients: readonly OwnedGradient[], scale: number): void
  zeroGradients(): void
}

export interface OwnedOptimizer {
  update(
    target: OwnedGradientTarget,
    options?: OptimizerUpdateOptions
  ): OptimizerUpdateMetrics | null
  flush(target: OwnedGradientTarget): OptimizerUpdateMetrics | null
  toJSON(): OptimizerState
}
