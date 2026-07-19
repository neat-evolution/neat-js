import {
  normalizeOwnedParameterValues,
  type OwnedParameterValue,
  ownedParameterKey,
} from '@neat-evolution/core'
import {
  type OptimizerSlotState,
  type OptimizerState,
  restoreOptimizer,
} from '@neat-evolution/optimizer'
import {
  type PPOLearnerState,
  type RunningMeanVarianceState,
  restoreRunningMeanVariance,
} from '@neat-evolution/rl-core'
import type { RNG } from '@neat-evolution/utils'
import {
  EXPERIMENTAL_PPO_STATE_VERSION,
  type ExperimentalPPOState,
  type ExperimentalPPOStatePolicy,
  type ExperimentalReproductionPolicy,
  type ExperimentalStateSummary,
} from './types.js'

export function createInheritedPPOLearnerState(
  freshState: PPOLearnerState,
  inheritedState: ExperimentalPPOState | undefined,
  policy: ExperimentalPPOStatePolicy
): PPOLearnerState | undefined {
  if (inheritedState == null || policy.arm === 'reset') return undefined
  const inherited = validateAndCloneExperimentalPPOState(inheritedState)
  assertCompatible(inherited, freshState.configSignature, policy)
  const next = structuredClone(freshState)
  if (inheritsAdam(policy)) {
    if (inherited.optimizer == null) {
      throw new Error('Experimental Adam inheritance state is missing')
    }
    next.optimizer = structuredClone(inherited.optimizer)
  }
  if (inheritsNormalization(policy)) {
    assignOptionalMoments(next, inherited)
  }
  return next
}

export function captureExperimentalPPOState(
  learnerState: PPOLearnerState,
  policy: ExperimentalPPOStatePolicy
): ExperimentalPPOState | undefined {
  assertCleanFinalizedState(learnerState)
  const state: ExperimentalPPOState = {
    version: EXPERIMENTAL_PPO_STATE_VERSION,
    ppoConfigSignature: learnerState.configSignature,
    taskInterfaceSignature: requireNonempty(
      policy.taskInterfaceSignature,
      'Experimental task-interface signature'
    ),
    ...(inheritsAdam(policy)
      ? { optimizer: cleanOptimizerState(learnerState.optimizer) }
      : {}),
    // Observation moments are part of the exact frozen actor transform even
    // when the next learner lifetime intentionally resets them.
    ...(learnerState.observationMoments != null
      ? {
          observationMoments: validateMoments(learnerState.observationMoments),
        }
      : {}),
    ...(inheritsNormalization(policy) &&
    learnerState.rewardReturnMoments != null
      ? {
          rewardReturnMoments: validateMoments(
            learnerState.rewardReturnMoments
          ),
        }
      : {}),
  }
  if (
    state.optimizer == null &&
    state.observationMoments == null &&
    state.rewardReturnMoments == null
  ) {
    return undefined
  }
  return validateAndCloneExperimentalPPOState(state)
}

export function reconcileExperimentalPPOState(
  state: ExperimentalPPOState | undefined,
  parameters: readonly OwnedParameterValue[],
  policy: ExperimentalReproductionPolicy
): ExperimentalPPOState | undefined {
  if (state == null) return undefined
  const next = validateAndCloneExperimentalPPOState(state)
  if (policy.optimizerMutation === 'reset') {
    delete next.optimizer
    return next
  }
  if (next.optimizer == null) return next
  next.optimizer = alignOptimizerState(
    next.optimizer,
    parameters,
    policy.optimizerMutation === 'decay'
      ? resolveMomentDecay(policy.momentDecay)
      : 1
  )
  return next
}

export function crossoverExperimentalPPOStates(
  leftState: ExperimentalPPOState | undefined,
  rightState: ExperimentalPPOState | undefined,
  parameters: readonly OwnedParameterValue[],
  policy: ExperimentalReproductionPolicy,
  rng: RNG
): ExperimentalPPOState | undefined {
  if (leftState == null && rightState == null) return undefined
  const left =
    leftState == null
      ? undefined
      : validateAndCloneExperimentalPPOState(leftState)
  const right =
    rightState == null
      ? undefined
      : validateAndCloneExperimentalPPOState(rightState)
  assertParentCompatibility(left, right)
  const template = structuredClone(requiredState(left ?? right))

  if (policy.optimizerCrossover === 'reset') {
    delete template.optimizer
  } else {
    const header = selectDefined(left?.optimizer, right?.optimizer, rng)
    if (header == null) {
      delete template.optimizer
    } else {
      template.optimizer = crossoverOptimizerState(
        header,
        left?.optimizer,
        right?.optimizer,
        parameters,
        rng
      )
    }
  }

  if (policy.normalizerCrossover === 'reset') {
    delete template.observationMoments
    delete template.rewardReturnMoments
  } else {
    assignSelectedNormalizer(template, left, right, rng)
  }
  return validateAndCloneExperimentalPPOState(template)
}

export function summarizeExperimentalPPOState(
  state: ExperimentalPPOState | undefined,
  policy: ExperimentalPPOStatePolicy
): ExperimentalStateSummary {
  return {
    arm: policy.arm,
    restoresOptimizer: inheritsAdam(policy),
    restoresNormalization: inheritsNormalization(policy),
    optimizerSlots: state?.optimizer?.slots.length ?? 0,
    optimizerUpdateStep: state?.optimizer?.updateStep ?? 0,
    observationSamples: state?.observationMoments?.count ?? 0,
    rewardSamples: state?.rewardReturnMoments?.count ?? 0,
    serializedBytes: state == null ? 0 : JSON.stringify(state).length,
  }
}

export function validateAndCloneExperimentalPPOState(
  state: ExperimentalPPOState
): ExperimentalPPOState {
  if (state.version !== EXPERIMENTAL_PPO_STATE_VERSION) {
    throw new Error(
      `Unsupported experimental PPO state version ${String(state.version)}`
    )
  }
  requireNonempty(state.ppoConfigSignature, 'Experimental PPO config signature')
  requireNonempty(
    state.taskInterfaceSignature,
    'Experimental task-interface signature'
  )
  return {
    version: EXPERIMENTAL_PPO_STATE_VERSION,
    ppoConfigSignature: state.ppoConfigSignature,
    taskInterfaceSignature: state.taskInterfaceSignature,
    ...(state.optimizer == null
      ? {}
      : { optimizer: cleanOptimizerState(state.optimizer) }),
    ...(state.observationMoments == null
      ? {}
      : { observationMoments: validateMoments(state.observationMoments) }),
    ...(state.rewardReturnMoments == null
      ? {}
      : { rewardReturnMoments: validateMoments(state.rewardReturnMoments) }),
  }
}

function alignOptimizerState(
  source: OptimizerState,
  parameters: readonly OwnedParameterValue[],
  momentDecay: number
): OptimizerState {
  const state = cleanOptimizerState(source)
  const sourceByKey = new Map(
    state.slots.map((slot) => [
      ownedParameterKey(slot.ownerId, slot.parameterId),
      slot,
    ])
  )
  state.slots = normalizeOwnedParameterValues(parameters).map((parameter) => {
    const existing = sourceByKey.get(
      ownedParameterKey(parameter.ownerId, parameter.parameterId)
    )
    if (existing == null) return neutralSlot(parameter)
    return {
      ...structuredClone(existing),
      accumulatedGradient: 0,
      firstMoment: existing.firstMoment * momentDecay,
      secondMoment: existing.secondMoment * momentDecay,
    }
  })
  state.parameterSetInitialized = true
  state.accumulationCount = 0
  state.contributionWeight = 0
  return cleanOptimizerState(state)
}

function crossoverOptimizerState(
  header: OptimizerState,
  left: OptimizerState | undefined,
  right: OptimizerState | undefined,
  parameters: readonly OwnedParameterValue[],
  rng: RNG
): OptimizerState {
  const next = cleanOptimizerState(header)
  const leftSlots = slotMap(left)
  const rightSlots = slotMap(right)
  next.slots = normalizeOwnedParameterValues(parameters).map((parameter) => {
    const key = ownedParameterKey(parameter.ownerId, parameter.parameterId)
    const selected = selectDefined(leftSlots.get(key), rightSlots.get(key), rng)
    return selected == null
      ? neutralSlot(parameter)
      : { ...structuredClone(selected), accumulatedGradient: 0 }
  })
  next.parameterSetInitialized = true
  next.accumulationCount = 0
  next.contributionWeight = 0
  return cleanOptimizerState(next)
}

function slotMap(
  state: OptimizerState | undefined
): ReadonlyMap<string, OptimizerSlotState> {
  if (state == null) return new Map()
  const clean = cleanOptimizerState(state)
  return new Map(
    clean.slots.map((slot) => [
      ownedParameterKey(slot.ownerId, slot.parameterId),
      slot,
    ])
  )
}

function neutralSlot(parameter: OwnedParameterValue): OptimizerSlotState {
  return {
    ownerId: structuredClone(parameter.ownerId),
    parameterId: structuredClone(parameter.parameterId),
    updateStep: 0,
    accumulatedGradient: 0,
    firstMoment: 0,
    secondMoment: 0,
  }
}

function cleanOptimizerState(source: OptimizerState): OptimizerState {
  const state = restoreOptimizer(source).toJSON()
  if (state.accumulationCount !== 0 || state.contributionWeight !== 0) {
    throw new Error(
      'Experimental optimizer history contains pending accumulation'
    )
  }
  for (const slot of state.slots) {
    if (slot.accumulatedGradient !== 0) {
      throw new Error(
        'Experimental optimizer history contains pending gradients'
      )
    }
  }
  return state
}

function assertCleanFinalizedState(state: PPOLearnerState): void {
  if (!state.finalized || state.episodeActive) {
    throw new Error('Experimental PPO export requires a finalized learner')
  }
  if (
    state.collector.currentEpisodeTransitions.length > 0 ||
    state.collector.batchTransitions.length > 0 ||
    state.collector.batchEpisodeIndices.length > 0 ||
    state.pendingObservation != null ||
    state.pendingDiagnostics != null
  ) {
    throw new Error('Experimental PPO export contains ephemeral learning work')
  }
  cleanOptimizerState(state.optimizer)
}

function assertCompatible(
  state: ExperimentalPPOState,
  configSignature: string,
  policy: ExperimentalPPOStatePolicy
): void {
  if (state.ppoConfigSignature !== configSignature) {
    throw new Error('Experimental inherited PPO configuration mismatch')
  }
  if (state.taskInterfaceSignature !== policy.taskInterfaceSignature) {
    throw new Error('Experimental inherited task-interface mismatch')
  }
}

function assertParentCompatibility(
  left: ExperimentalPPOState | undefined,
  right: ExperimentalPPOState | undefined
): void {
  if (left == null || right == null) return
  if (left.ppoConfigSignature !== right.ppoConfigSignature) {
    throw new Error('Experimental parent PPO configurations do not match')
  }
  if (left.taskInterfaceSignature !== right.taskInterfaceSignature) {
    throw new Error('Experimental parent task interfaces do not match')
  }
  if (
    left.optimizer != null &&
    right.optimizer != null &&
    JSON.stringify(left.optimizer.config) !==
      JSON.stringify(right.optimizer.config)
  ) {
    throw new Error('Experimental parent optimizer configurations do not match')
  }
}

function assignOptionalMoments(
  target: PPOLearnerState,
  source: ExperimentalPPOState
): void {
  if (source.observationMoments == null) {
    delete target.observationMoments
  } else {
    target.observationMoments = validateMoments(source.observationMoments)
  }
  if (source.rewardReturnMoments == null) {
    delete target.rewardReturnMoments
  } else {
    target.rewardReturnMoments = validateMoments(source.rewardReturnMoments)
  }
}

function assignSelectedNormalizer(
  target: ExperimentalPPOState,
  left: ExperimentalPPOState | undefined,
  right: ExperimentalPPOState | undefined,
  rng: RNG
): void {
  const observation = selectDefined(
    left?.observationMoments,
    right?.observationMoments,
    rng
  )
  const reward = selectDefined(
    left?.rewardReturnMoments,
    right?.rewardReturnMoments,
    rng
  )
  if (observation == null) delete target.observationMoments
  else target.observationMoments = validateMoments(observation)
  if (reward == null) delete target.rewardReturnMoments
  else target.rewardReturnMoments = validateMoments(reward)
}

function validateMoments(
  state: RunningMeanVarianceState
): RunningMeanVarianceState {
  return restoreRunningMeanVariance(state).toJSON()
}

function selectDefined<T>(
  left: T | undefined,
  right: T | undefined,
  rng: RNG
): T | undefined {
  if (left == null) return right
  if (right == null) return left
  return rng.gen() < 0.5 ? left : right
}

function requiredState(
  state: ExperimentalPPOState | undefined
): ExperimentalPPOState {
  if (state == null) throw new Error('Experimental PPO state is missing')
  return state
}

function resolveMomentDecay(value: number | undefined): number {
  const decay = value ?? 0.5
  if (!Number.isFinite(decay) || decay < 0 || decay > 1) {
    throw new Error('Experimental moment decay must be between zero and one')
  }
  return decay
}

function inheritsAdam(policy: ExperimentalPPOStatePolicy): boolean {
  return policy.arm === 'adam' || policy.arm === 'adam-and-normalization'
}

function inheritsNormalization(policy: ExperimentalPPOStatePolicy): boolean {
  return (
    policy.arm === 'normalization' || policy.arm === 'adam-and-normalization'
  )
}

function requireNonempty(value: string, label: string): string {
  if (value.length === 0) throw new Error(`${label} must not be empty`)
  return value
}
