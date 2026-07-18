import {
  normalizeOwnedGradients,
  normalizeOwnedParameterValues,
  type OwnedGradient,
  type OwnedParameterValue,
  ownedParameterKey,
  ownedParameterSetSignature,
  parameterOwnerKey,
} from '@neat-evolution/core'
import { learningRateAt, normalizeLearningRate } from './learningRate.js'
import {
  type NormalizedOptimizerConfig,
  OPTIMIZER_METRICS_VERSION,
  OPTIMIZER_STATE_VERSION,
  type OptimizerConfig,
  type OptimizerSlotState,
  type OptimizerState,
  type OptimizerUpdateMetrics,
  type OptimizerUpdateOptions,
  type OwnedGradientTarget,
  type OwnedOptimizer,
  type OwnerOptimizerPolicy,
} from './types.js'

const DEFAULT_BETA1 = 0.9
const DEFAULT_BETA2 = 0.999
const DEFAULT_EPSILON = 1e-7

export function createOptimizer(config: OptimizerConfig): OwnedOptimizer {
  return createOptimizerFromState(createInitialState(normalizeConfig(config)))
}

export function restoreOptimizer(state: OptimizerState): OwnedOptimizer {
  return createOptimizerFromState(validateAndCloneState(state))
}

function createOptimizerFromState(
  initialState: OptimizerState
): OwnedOptimizer {
  const state = initialState
  const policyByOwner = new Map(
    state.config.ownerPolicies.map((policy) => [
      parameterOwnerKey(policy.ownerId),
      policy,
    ])
  )

  const update = (
    target: OwnedGradientTarget,
    options: OptimizerUpdateOptions = {}
  ): OptimizerUpdateMetrics | null => {
    const weight = options.weight ?? 1
    assertPositiveFinite(weight, 'Optimizer contribution weight')
    const manifest = resolveParameterManifest(
      state,
      normalizeOwnedParameterValues(target.getOwnedParameters())
    )
    const gradients = alignSparseGradients(
      manifest,
      normalizeOwnedGradients(target.getOwnedGradients())
    )
    validateGradientMerge(state, gradients, weight)

    const shouldApply =
      options.flush === true ||
      state.accumulationCount + 1 >= state.config.accumulationSteps
    if (!shouldApply) {
      target.zeroGradients()
      initializeSlots(state, manifest)
      state.parameterSetInitialized = true
      mergeGradients(state, gradients, weight)
      state.accumulationCount += 1
      state.contributionWeight += weight
      return null
    }

    const plan = createUpdate(state, policyByOwner, manifest, gradients, weight)
    if (plan.transformed.length > 0) {
      target.applyOwnedGradients(plan.transformed, 1)
    }
    target.zeroGradients()
    commitUpdate(state, manifest, plan)
    return plan.metrics
  }

  return {
    update,
    flush(target) {
      if (state.accumulationCount === 0) return null
      const plan = createUpdate(state, policyByOwner, state.slots)
      if (plan.transformed.length > 0) {
        target.applyOwnedGradients(plan.transformed, 1)
      }
      target.zeroGradients()
      commitUpdate(state, state.slots, plan)
      return plan.metrics
    },
    toJSON() {
      return structuredClone(state)
    },
  }
}

function resolveParameterManifest(
  state: OptimizerState,
  parameters: readonly OwnedParameterValue[]
): OptimizerSlotState[] {
  const proposed = parameters.map((parameter) => ({
    ownerId: structuredClone(parameter.ownerId),
    parameterId: structuredClone(parameter.parameterId),
    updateStep: 0,
    accumulatedGradient: 0,
    firstMoment: 0,
    secondMoment: 0,
  }))
  if (!state.parameterSetInitialized) return proposed
  const existingKeys = state.slots.map((slot) =>
    ownedParameterKey(slot.ownerId, slot.parameterId)
  )
  const proposedKeys = proposed.map((slot) =>
    ownedParameterKey(slot.ownerId, slot.parameterId)
  )
  const existing = new Set(existingKeys)
  const next = new Set(proposedKeys)
  const added = proposedKeys.filter((key) => !existing.has(key))
  const removed = existingKeys.filter((key) => !next.has(key))
  if (added.length > 0 || removed.length > 0) {
    throw new Error(
      `Optimizer parameter manifest changed during its lifetime (added: ${formatKeys(added)}; removed: ${formatKeys(removed)})`
    )
  }
  return state.slots
}

function alignSparseGradients(
  manifest: readonly OptimizerSlotState[],
  sparseGradients: readonly OwnedGradient[]
): OwnedGradient[] {
  const indexByKey = new Map<string, number>()
  const result = manifest.map((parameter, index) => {
    indexByKey.set(
      ownedParameterKey(parameter.ownerId, parameter.parameterId),
      index
    )
    return {
      ownerId: parameter.ownerId,
      parameterId: parameter.parameterId,
      value: 0,
    }
  })
  for (const gradient of sparseGradients) {
    const key = ownedParameterKey(gradient.ownerId, gradient.parameterId)
    const index = indexByKey.get(key)
    if (index == null) {
      throw new Error(
        `Optimizer gradient ${key} is not declared in the parameter manifest`
      )
    }
    const target = result[index]
    if (target == null) {
      throw new Error(`Optimizer manifest index ${index} is missing`)
    }
    target.value = gradient.value
  }
  return result
}

function formatKeys(keys: readonly string[]): string {
  return keys.length === 0 ? 'none' : keys.join(', ')
}

interface UpdatePlan {
  transformed: OwnedGradient[]
  metrics: OptimizerUpdateMetrics
  firstMoments?: Float64Array
  secondMoments?: Float64Array
  slotUpdateSteps?: number[]
}

/** Compute a rollback-safe update without cloning the high-volume slot tree. */
function createUpdate(
  state: OptimizerState,
  policyByOwner: ReadonlyMap<string, OwnerOptimizerPolicy>,
  identities: readonly OptimizerSlotState[],
  gradients?: readonly OwnedGradient[],
  weight = 0
): UpdatePlan {
  const accumulationCount =
    state.accumulationCount + (gradients == null ? 0 : 1)
  const contributionWeight =
    state.contributionWeight + (gradients == null ? 0 : weight)
  if (accumulationCount === 0 || contributionWeight <= 0) {
    throw new Error('Cannot create an optimizer update without gradients')
  }
  // Scaled sum-of-squares avoids both argument spreading and overflow for the
  // large parameter trees produced by indirect algorithms.
  let normScale = 0
  let normSum = 1
  for (let index = 0; index < identities.length; index++) {
    const slot = identities[index]
    if (slot == null) continue
    const policy = policyByOwner.get(parameterOwnerKey(slot.ownerId))
    if (policy?.frozen === true) continue
    const absolute = Math.abs(
      reduceSlotGradient(state, gradients, weight, contributionWeight, index)
    )
    if (absolute === 0) continue
    if (normScale < absolute) {
      normSum = 1 + normSum * (normScale / absolute) ** 2
      normScale = absolute
    } else {
      normSum += (absolute / normScale) ** 2
    }
  }
  const gradientNorm = normScale === 0 ? 0 : normScale * Math.sqrt(normSum)
  if (!Number.isFinite(gradientNorm)) {
    throw new Error('Optimizer gradient norm must be finite')
  }
  const clipScale =
    state.config.clipGlobalNorm != null &&
    gradientNorm > state.config.clipGlobalNorm
      ? state.config.clipGlobalNorm / gradientNorm
      : 1
  const clippedGradientNorm = gradientNorm * clipScale
  const learningRate = learningRateAt(
    state.config.learningRate,
    state.updateStep
  )
  const nextUpdateStep = state.updateStep + 1

  const transformed: OwnedGradient[] = []
  const firstMoments =
    state.config.kind === 'adam'
      ? new Float64Array(identities.length)
      : undefined
  const secondMoments =
    state.config.kind === 'adam'
      ? new Float64Array(identities.length)
      : undefined
  const slotUpdateSteps =
    state.config.kind === 'adam'
      ? new Array<number>(identities.length)
      : undefined
  for (let index = 0; index < identities.length; index++) {
    const slot = identities[index]
    if (slot == null) continue
    const policy = policyByOwner.get(parameterOwnerKey(slot.ownerId))
    if (policy?.frozen === true) {
      if (firstMoments != null) {
        firstMoments[index] = state.slots[index]?.firstMoment ?? 0
      }
      if (secondMoments != null) {
        secondMoments[index] = state.slots[index]?.secondMoment ?? 0
      }
      if (slotUpdateSteps != null) {
        slotUpdateSteps[index] =
          state.slots[index]?.updateStep ?? state.updateStep
      }
      continue
    }
    const clipped =
      reduceSlotGradient(state, gradients, weight, contributionWeight, index) *
      clipScale
    const ownerScale = policy?.learningRateScale ?? 1
    let transformedValue: number
    if (state.config.kind === 'adam') {
      const nextSlotUpdateStep =
        (state.slots[index]?.updateStep ?? state.updateStep) + 1
      const firstMoment =
        state.config.beta1 * (state.slots[index]?.firstMoment ?? 0) +
        (1 - state.config.beta1) * clipped
      const secondMoment =
        state.config.beta2 * (state.slots[index]?.secondMoment ?? 0) +
        (1 - state.config.beta2) * clipped * clipped
      if (firstMoments == null || secondMoments == null) {
        throw new Error('Adam optimizer moment buffers are missing')
      }
      if (slotUpdateSteps == null) {
        throw new Error('Adam optimizer slot ages are missing')
      }
      firstMoments[index] = firstMoment
      secondMoments[index] = secondMoment
      slotUpdateSteps[index] = nextSlotUpdateStep
      const beta1Power = 1 - state.config.beta1 ** nextSlotUpdateStep
      const beta2Power = 1 - state.config.beta2 ** nextSlotUpdateStep
      const correctedFirst = firstMoment / beta1Power
      const correctedSecond = secondMoment / beta2Power
      transformedValue =
        (learningRate * ownerScale * correctedFirst) /
        (Math.sqrt(correctedSecond) + state.config.epsilon)
    } else {
      transformedValue = learningRate * ownerScale * clipped
    }
    const key = ownedParameterKey(slot.ownerId, slot.parameterId)
    if (!Number.isFinite(transformedValue)) {
      throw new Error(`Optimizer update for ${key} must be finite`)
    }
    if (transformedValue !== 0) {
      transformed.push({
        ownerId: slot.ownerId,
        parameterId: slot.parameterId,
        value: transformedValue,
      })
    }
  }

  return {
    transformed,
    metrics: {
      version: OPTIMIZER_METRICS_VERSION,
      optimizer: state.config.kind,
      updateStep: nextUpdateStep,
      accumulationCount,
      contributionWeight,
      parameterCount: identities.length,
      updatedParameterCount: transformed.length,
      gradientNorm,
      clippedGradientNorm,
      clipScale,
      learningRate,
    },
    ...(firstMoments == null ? {} : { firstMoments }),
    ...(secondMoments == null ? {} : { secondMoments }),
    ...(slotUpdateSteps == null ? {} : { slotUpdateSteps }),
  }
}

function reduceSlotGradient(
  state: OptimizerState,
  gradients: readonly OwnedGradient[] | undefined,
  weight: number,
  contributionWeight: number,
  index: number
): number {
  const accumulated =
    (state.slots[index]?.accumulatedGradient ?? 0) +
    (gradients?.[index]?.value ?? 0) * weight
  return state.config.reduction === 'mean'
    ? accumulated / contributionWeight
    : accumulated
}

function commitUpdate(
  state: OptimizerState,
  manifest: readonly OptimizerSlotState[],
  plan: UpdatePlan
): void {
  initializeSlots(state, manifest)
  for (let index = 0; index < state.slots.length; index++) {
    const slot = state.slots[index]
    if (slot == null) continue
    slot.accumulatedGradient = 0
    if (plan.firstMoments != null) {
      slot.firstMoment = plan.firstMoments[index] as number
    }
    if (plan.secondMoments != null) {
      slot.secondMoment = plan.secondMoments[index] as number
    }
    if (plan.slotUpdateSteps != null) {
      slot.updateStep = plan.slotUpdateSteps[index] as number
    }
  }
  state.parameterSetInitialized = true
  state.updateStep += 1
  state.accumulationCount = 0
  state.contributionWeight = 0
}

function validateGradientMerge(
  state: OptimizerState,
  gradients: readonly OwnedGradient[],
  weight: number
): void {
  for (let index = 0; index < gradients.length; index++) {
    const gradient = gradients[index]
    if (gradient == null) continue
    const contribution = gradient.value * weight
    const accumulated =
      (state.slots[index]?.accumulatedGradient ?? 0) + contribution
    if (!Number.isFinite(accumulated)) {
      const key = ownedParameterKey(gradient.ownerId, gradient.parameterId)
      throw new Error(
        `Accumulated optimizer gradient for ${key} must be finite`
      )
    }
  }
}

function mergeGradients(
  state: OptimizerState,
  gradients: readonly OwnedGradient[],
  weight: number
): void {
  for (let index = 0; index < gradients.length; index++) {
    const gradient = gradients[index]
    const slot = state.slots[index]
    if (gradient == null || slot == null) {
      throw new Error('Optimizer parameter set is incomplete')
    }
    slot.accumulatedGradient += gradient.value * weight
  }
}

function initializeSlots(
  state: OptimizerState,
  manifest: readonly OptimizerSlotState[]
): void {
  if (state.parameterSetInitialized) return
  state.slots = manifest.map(cloneSerializableSlot)
}

function normalizeConfig(config: OptimizerConfig): NormalizedOptimizerConfig {
  if (config == null || (config.kind !== 'sgd' && config.kind !== 'adam')) {
    throw new TypeError('Optimizer kind must be "sgd" or "adam"')
  }
  const accumulationSteps = config.accumulationSteps ?? 1
  if (!Number.isSafeInteger(accumulationSteps) || accumulationSteps <= 0) {
    throw new RangeError('Optimizer accumulationSteps must be positive')
  }
  const reduction = config.reduction ?? 'sum'
  if (reduction !== 'sum' && reduction !== 'mean') {
    throw new TypeError('Optimizer reduction must be "sum" or "mean"')
  }
  if (config.clipGlobalNorm != null) {
    assertPositiveFinite(config.clipGlobalNorm, 'Optimizer clipGlobalNorm')
  }
  const ownerPolicies = normalizeOwnerPolicies(config.ownerPolicies ?? [])
  const base = {
    learningRate: normalizeLearningRate(config.learningRate),
    reduction,
    accumulationSteps,
    ownerPolicies,
    ...(config.clipGlobalNorm == null
      ? {}
      : { clipGlobalNorm: config.clipGlobalNorm }),
  }
  if (config.kind === 'sgd') return { ...base, kind: 'sgd' }
  const beta1 = config.beta1 ?? DEFAULT_BETA1
  const beta2 = config.beta2 ?? DEFAULT_BETA2
  const epsilon = config.epsilon ?? DEFAULT_EPSILON
  assertExclusiveProbability(beta1, 'Adam beta1')
  assertExclusiveProbability(beta2, 'Adam beta2')
  assertPositiveFinite(epsilon, 'Adam epsilon')
  return { ...base, kind: 'adam', beta1, beta2, epsilon }
}

function normalizeOwnerPolicies(
  policies: readonly OwnerOptimizerPolicy[]
): OwnerOptimizerPolicy[] {
  const result: OwnerOptimizerPolicy[] = []
  const owners = new Set<string>()
  for (const policy of policies) {
    const key = parameterOwnerKey(policy.ownerId)
    if (owners.has(key)) {
      throw new Error(`Duplicate optimizer owner policy ${key}`)
    }
    owners.add(key)
    if (policy.learningRateScale != null) {
      assertNonnegativeFinite(
        policy.learningRateScale,
        `Optimizer learning-rate scale for ${key}`
      )
    }
    result.push({
      ownerId: structuredClone(policy.ownerId),
      ...(policy.frozen == null ? {} : { frozen: policy.frozen }),
      ...(policy.learningRateScale == null
        ? {}
        : { learningRateScale: policy.learningRateScale }),
    })
  }
  return result
}

function createInitialState(config: NormalizedOptimizerConfig): OptimizerState {
  return {
    version: OPTIMIZER_STATE_VERSION,
    config,
    updateStep: 0,
    accumulationCount: 0,
    contributionWeight: 0,
    parameterSetInitialized: false,
    slots: [],
  }
}

function validateAndCloneState(state: OptimizerState): OptimizerState {
  if (state.version !== OPTIMIZER_STATE_VERSION) {
    throw new Error(
      `Unsupported optimizer state version ${String(state.version)}`
    )
  }
  const normalizedConfig = normalizeConfig(state.config)
  assertNonnegativeInteger(state.updateStep, 'Optimizer updateStep')
  assertNonnegativeInteger(
    state.accumulationCount,
    'Optimizer accumulationCount'
  )
  assertNonnegativeFinite(
    state.contributionWeight,
    'Optimizer contributionWeight'
  )
  if ((state.accumulationCount === 0) !== (state.contributionWeight === 0)) {
    throw new Error(
      'Optimizer accumulation count and weight must be empty together'
    )
  }
  if (typeof state.parameterSetInitialized !== 'boolean') {
    throw new Error('Optimizer parameterSetInitialized must be boolean')
  }
  if (!state.parameterSetInitialized && state.slots.length > 0) {
    throw new Error('Uninitialized optimizer state cannot contain slots')
  }
  const slots = state.slots.map((slot) => {
    assertFinite(slot.accumulatedGradient, 'Optimizer accumulated gradient')
    assertFinite(slot.firstMoment, 'Optimizer first moment')
    assertFinite(slot.secondMoment, 'Optimizer second moment')
    if (slot.secondMoment < 0) {
      throw new Error('Optimizer second moment must be non-negative')
    }
    const slotUpdateStep = slot.updateStep ?? state.updateStep
    assertNonnegativeInteger(slotUpdateStep, 'Optimizer slot updateStep')
    return cloneSerializableSlot({ ...slot, updateStep: slotUpdateStep })
  })
  ownedParameterSetSignature(slots)
  return {
    version: OPTIMIZER_STATE_VERSION,
    config: normalizedConfig,
    updateStep: state.updateStep,
    accumulationCount: state.accumulationCount,
    contributionWeight: state.contributionWeight,
    parameterSetInitialized: state.parameterSetInitialized,
    slots,
  }
}

function cloneSerializableSlot(slot: OptimizerSlotState): OptimizerSlotState {
  return {
    ownerId: structuredClone(slot.ownerId),
    parameterId: structuredClone(slot.parameterId),
    ...(slot.updateStep == null ? {} : { updateStep: slot.updateStep }),
    accumulatedGradient: slot.accumulatedGradient,
    firstMoment: slot.firstMoment,
    secondMoment: slot.secondMoment,
  }
}

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be positive and finite`)
  }
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative`)
  }
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be finite`)
  }
}

function assertExclusiveProbability(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError(`${label} must be in [0, 1)`)
  }
}

function assertNonnegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`)
  }
}
