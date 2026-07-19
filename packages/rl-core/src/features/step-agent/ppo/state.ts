import type { ActorCriticTransition } from '../../actor-critic/types.js'
import type { RunningMeanVariance } from '../../normalization/RunningMeanVariance.js'
import { validateDiscretePolicyOutput } from '../../policy/DiscretePolicy.js'
import { computeActionLogProbability } from '../../policy-gradient/actionLogProbabilities.js'
import type {
  NormalizedPPOConfig,
  PPODiagnosticAccumulatorState,
  PPOLearnerState,
} from './types.js'
import { PPO_LEARNER_STATE_VERSION } from './types.js'

export function validatePPOInitialState(
  state: PPOLearnerState | undefined,
  configSignature: string
): void {
  if (state == null) return
  if (state.version !== PPO_LEARNER_STATE_VERSION) {
    throw new Error(`Unsupported PPO learner state version ${state.version}`)
  }
  if (state.configSignature !== configSignature) {
    throw new Error('PPO learner state configuration mismatch')
  }
  if (typeof state.episodeActive !== 'boolean') {
    throw new Error('PPO learner episode-active state must be boolean')
  }
  if (typeof state.finalized !== 'boolean') {
    throw new Error('PPO learner finalized state must be boolean')
  }
  if (state.finalized && state.episodeActive) {
    throw new Error('A finalized PPO learner cannot have an active episode')
  }
  if (
    !Number.isSafeInteger(state.randomDrawCount) ||
    state.randomDrawCount < 0
  ) {
    throw new Error('PPO learner RNG draw count must be non-negative')
  }
  if (!Number.isFinite(state.discountedRewardReturn)) {
    throw new Error('PPO learner discounted reward return must be finite')
  }
  if (
    !Number.isSafeInteger(state.targetKLEarlyStopCount) ||
    state.targetKLEarlyStopCount < 0
  ) {
    throw new Error('PPO learner target-KL stop count must be non-negative')
  }
}

export function validatePPORestoredState(
  state: PPOLearnerState | undefined,
  config: NormalizedPPOConfig,
  observationMoments: RunningMeanVariance | undefined,
  rewardReturnMoments: RunningMeanVariance | undefined,
  pendingObservation: PPOLearnerState['pendingObservation']
): void {
  if (state == null) return
  if (rewardReturnMoments != null && rewardReturnMoments.dimension !== 1) {
    throw new Error('PPO reward normalization must have dimension 1')
  }
  if (
    (config.rewardNormalization == null || !state.episodeActive) &&
    state.discountedRewardReturn !== 0
  ) {
    throw new Error(
      'PPO learner discounted reward return is incompatible with its episode state'
    )
  }
  validatePendingObservation(
    pendingObservation,
    state.episodeActive,
    config,
    observationMoments
  )
  validatePendingDiagnostics(state.pendingDiagnostics, state, config)
  for (const transition of [
    ...state.collector.currentEpisodeTransitions,
    ...state.collector.batchTransitions,
  ]) {
    validateRestoredTransition(transition, config)
  }
  if (
    !state.episodeActive &&
    state.collector.currentEpisodeTransitions.length
  ) {
    throw new Error(
      'PPO learner cannot retain current-episode transitions without an active episode'
    )
  }
  if (
    state.finalized &&
    (state.collector.currentEpisodeTransitions.length > 0 ||
      state.collector.batchTransitions.length > 0)
  ) {
    throw new Error('Finalized PPO learner state contains pending rollout data')
  }
}

function validatePendingObservation(
  pending: PPOLearnerState['pendingObservation'],
  episodeActive: boolean,
  config: NormalizedPPOConfig,
  moments: RunningMeanVariance | undefined
): void {
  if (pending == null) return
  if (config.observationNormalization == null) {
    throw new Error(
      'PPO learner state contains a pending normalized observation for a disabled configuration'
    )
  }
  if (!episodeActive) {
    throw new Error(
      'PPO learner state contains a pending observation without an active episode'
    )
  }
  if (
    !(pending.raw instanceof Float64Array) ||
    !(pending.normalized instanceof Float64Array)
  ) {
    throw new Error('PPO learner pending observation must use Float64Array')
  }
  if (
    pending.raw.length === 0 ||
    pending.raw.length !== pending.normalized.length
  ) {
    throw new Error('PPO learner pending observation dimensions must align')
  }
  if (moments == null || moments.dimension !== pending.raw.length) {
    throw new Error(
      'PPO learner pending observation does not match running moments'
    )
  }
  assertFiniteValues(pending.raw, 'PPO learner pending raw observation')
  assertFiniteValues(
    pending.normalized,
    'PPO learner pending normalized observation'
  )
}

function validatePendingDiagnostics(
  pending: PPODiagnosticAccumulatorState | undefined,
  state: PPOLearnerState,
  config: NormalizedPPOConfig
): void {
  const hasOptimizerAccumulation = state.optimizer.accumulationCount > 0
  if ((pending != null) !== hasOptimizerAccumulation) {
    throw new Error(
      'PPO learner diagnostics must align with optimizer accumulation state'
    )
  }
  if (pending == null) return
  if (!Number.isSafeInteger(pending.samples) || pending.samples <= 0) {
    throw new Error('PPO learner diagnostic samples must be a positive integer')
  }
  for (const [label, value] of Object.entries(pending.loss)) {
    if (!Number.isFinite(value)) {
      throw new Error(`PPO learner diagnostic ${label} loss must be finite`)
    }
  }
  assertFiniteDiagnostic(pending.approximateKL, 'approximate KL')
  assertFiniteDiagnostic(pending.clipFraction, 'clip fraction')
  assertFiniteDiagnostic(pending.explainedVariance, 'explained variance')
  assertFiniteDiagnostic(pending.currentValueSum, 'current value sum')
  assertFiniteDiagnostic(pending.returnTargetSum, 'return target sum')
  assertNonnegativeFinite(
    pending.clipRange,
    'PPO learner diagnostic clip range'
  )
  if (
    !Number.isSafeInteger(pending.epoch) ||
    pending.epoch < 0 ||
    pending.epoch >= config.epochs
  ) {
    throw new Error('PPO learner diagnostic epoch is out of range')
  }
  if ((pending.valueClipRange != null) !== (config.valueClipRange != null)) {
    throw new Error(
      'PPO learner diagnostic value clip range does not match configuration'
    )
  }
  if (pending.valueClipRange != null) {
    assertNonnegativeFinite(
      pending.valueClipRange,
      'PPO learner diagnostic value clip range'
    )
  }
}

function validateRestoredTransition(
  transition: ActorCriticTransition,
  config: NormalizedPPOConfig
): void {
  if (
    !(transition.state instanceof Float64Array) ||
    !(transition.nextState instanceof Float64Array) ||
    !(transition.rawOutput instanceof Float64Array) ||
    !(transition.action instanceof Float64Array) ||
    !(transition.actionProbabilities instanceof Float64Array)
  ) {
    throw new Error('PPO learner transitions must use Float64Array values')
  }
  assertFiniteValues(transition.state, 'PPO learner transition state')
  assertFiniteValues(transition.nextState, 'PPO learner transition next state')
  if (transition.state.length !== transition.nextState.length) {
    throw new Error('PPO learner transition state dimensions must align')
  }
  if (transition.rawOutput.length !== 0) {
    throw new Error('PPO learner transition contains unsupported raw output')
  }
  if (
    transition.action.length !== config.policyOutputCount ||
    transition.actionProbabilities.length !== config.policyOutputCount
  ) {
    throw new Error('PPO learner transition policy dimensions must align')
  }
  validateStoredAction(transition.action, config.factorSizes)
  const policyOutput = new Float64Array(config.totalOutputCount)
  policyOutput.set(transition.actionProbabilities)
  policyOutput[config.policyOutputCount] = transition.valueEstimate
  validateDiscretePolicyOutput(
    policyOutput,
    config.policy,
    'PPO learner transition output'
  )
  assertFiniteDiagnostic(transition.reward, 'transition reward')
  assertFiniteDiagnostic(transition.nextValueEstimate, 'next value estimate')
  assertFiniteDiagnostic(
    transition.actionLogProbability,
    'action log probability'
  )
  if (
    typeof transition.terminated !== 'boolean' ||
    typeof transition.truncated !== 'boolean'
  ) {
    throw new Error('PPO learner transition completion flags must be boolean')
  }
  const expectedLogProbability = computeActionLogProbability(
    transition.action,
    transition.actionProbabilities
  )
  if (transition.actionLogProbability !== expectedLogProbability) {
    throw new Error('PPO learner transition action probability mismatch')
  }
}

function validateStoredAction(
  action: Float64Array,
  factorSizes: readonly number[]
): void {
  let offset = 0
  for (const size of factorSizes) {
    let selected = 0
    for (let index = 0; index < size; index++) {
      const value = action[offset + index] as number
      if (value !== 0 && value !== 1) {
        throw new Error('PPO learner transition action must be one-hot')
      }
      selected += value
    }
    if (selected !== 1) {
      throw new Error('PPO learner transition action must select every factor')
    }
    offset += size
  }
}

function assertFiniteValues(values: Float64Array, label: string): void {
  for (let index = 0; index < values.length; index++) {
    if (!Number.isFinite(values[index])) {
      throw new Error(`${label} ${index} must be finite`)
    }
  }
}

function assertFiniteDiagnostic(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`PPO learner diagnostic ${label} must be finite`)
  }
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be finite and non-negative`)
  }
}
