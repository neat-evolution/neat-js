import type { OwnedParameterValue } from '@neat-evolution/core'
import type { OptimizerState } from '@neat-evolution/optimizer'
import type {
  PPOLearnerState,
  RunningMeanVarianceState,
} from '@neat-evolution/rl-core'

export const EXPERIMENTAL_PPO_STATE_VERSION = 1 as const

export type ExperimentalPPOInheritanceArm =
  | 'reset'
  | 'adam'
  | 'normalization'
  | 'adam-and-normalization'

export type ExperimentalOptimizerMutationPolicy = 'retain' | 'decay' | 'reset'

export interface ExperimentalPPOState {
  version: typeof EXPERIMENTAL_PPO_STATE_VERSION
  ppoConfigSignature: string
  taskInterfaceSignature: string
  optimizer?: OptimizerState
  observationMoments?: RunningMeanVarianceState
  rewardReturnMoments?: RunningMeanVarianceState
}

export interface ExperimentalPPOStatePolicy {
  arm: ExperimentalPPOInheritanceArm
  taskInterfaceSignature: string
}

export interface ExperimentalReproductionPolicy {
  optimizerMutation: ExperimentalOptimizerMutationPolicy
  momentDecay?: number
  optimizerCrossover?: 'random-parent' | 'reset'
  normalizerCrossover?: 'random-parent' | 'reset'
}

export interface ExperimentalStateSummary {
  arm: ExperimentalPPOInheritanceArm
  restoresOptimizer: boolean
  restoresNormalization: boolean
  optimizerSlots: number
  optimizerUpdateStep: number
  observationSamples: number
  rewardSamples: number
  serializedBytes: number
}

export interface ExperimentalInitialStateSummary {
  optimizerSlots: number
  optimizerUpdateStep: number
  observationSamples: number
  rewardSamples: number
}

export interface ExperimentalLearningStateOwner {
  readonly revision: number
  getExperimentalPPOState(): ExperimentalPPOState | undefined
  stageExperimentalPPOState(
    sourceParameters: readonly OwnedParameterValue[],
    state: ExperimentalPPOState | undefined
  ): void
}

export interface ExperimentalPPOAgentOptions extends Record<string, unknown> {
  config: import('@neat-evolution/rl-core').PPOStepAgentConfig
  inheritance: import('@neat-evolution/evaluation-runtime').LearningInheritance
  experimentalState: ExperimentalPPOStatePolicy
}

export interface ExperimentalCleanStateOptions {
  policy: ExperimentalPPOStatePolicy
  freshState: PPOLearnerState
}
