import {
  normalizeOwnedGradients,
  normalizeOwnedParameterValues,
  type OwnedGradient,
  type OwnedParameterValue,
  ownedParameterKey,
  ownedParameterSetSignature,
  parameterOwnerKey,
  parameterRole,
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
  type RestorableOptimizerState,
} from './types.js'

const DEFAULT_BETA1 = 0.9
const DEFAULT_BETA2 = 0.999
const DEFAULT_EPSILON = 1e-7
const DEFAULT_RHO = 0.9
const DEFAULT_WEIGHT_DECAY = 0.004
const MAX_FINITE = Number.MAX_VALUE

export function createOptimizer(config: OptimizerConfig): OwnedOptimizer {
  return createOptimizerFromState(createInitialState(normalizeConfig(config)))
}

export function restoreOptimizer(
  state: RestorableOptimizerState
): OwnedOptimizer {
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
  let parameterIndexByKey = createParameterIndex(state.slots)

  const update = (
    target: OwnedGradientTarget,
    options: OptimizerUpdateOptions = {}
  ): OptimizerUpdateMetrics | null => {
    const weight = options.weight ?? 1
    assertPositiveFinite(weight, 'Optimizer contribution weight')
    const initialParameters = state.parameterSetInitialized
      ? undefined
      : normalizeOwnedParameterValues(target.getOwnedParameters())
    const manifest =
      initialParameters == null
        ? state.slots
        : createParameterManifest(initialParameters)
    const manifestIndex = state.parameterSetInitialized
      ? parameterIndexByKey
      : createParameterIndex(manifest)
    const gradients = alignSparseGradients(
      manifest,
      normalizeOwnedGradients(target.getOwnedGradients()),
      manifestIndex
    )
    const shouldApply =
      options.flush === true ||
      state.accumulationCount + 1 >= state.config.accumulationSteps
    if (!shouldApply) {
      target.zeroGradients()
      initializeSlots(state, manifest)
      state.parameterSetInitialized = true
      parameterIndexByKey = manifestIndex
      mergeGradients(state, gradients, weight)
      state.accumulationCount += 1
      state.contributionWeight += weight
      return null
    }

    const parameterValues =
      state.config.kind === 'adamw'
        ? alignParameterValues(
            manifest,
            initialParameters ??
              normalizeOwnedParameterValues(target.getOwnedParameters())
          )
        : undefined
    const plan = createUpdate(
      state,
      policyByOwner,
      manifest,
      gradients,
      weight,
      parameterValues
    )
    if (plan.transformed.length > 0) {
      target.applyOwnedGradients(plan.transformed, 1)
    }
    target.zeroGradients()
    commitUpdate(state, manifest, plan)
    parameterIndexByKey = manifestIndex
    return plan.metrics
  }

  return {
    update,
    flush(target) {
      if (state.accumulationCount === 0) return null
      const parameterValues =
        state.config.kind === 'adamw'
          ? alignParameterValues(
              state.slots,
              normalizeOwnedParameterValues(target.getOwnedParameters())
            )
          : undefined
      const plan = createUpdate(
        state,
        policyByOwner,
        state.slots,
        undefined,
        0,
        parameterValues
      )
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

function createParameterManifest(
  parameters: readonly OwnedParameterValue[]
): OptimizerSlotState[] {
  return parameters.map((parameter) => ({
    ownerId: structuredClone(parameter.ownerId),
    parameterId: structuredClone(parameter.parameterId),
    updateStep: 0,
    accumulatedGradient: 0,
    firstMoment: 0,
    secondMoment: 0,
  }))
}

function alignSparseGradients(
  manifest: readonly OptimizerSlotState[],
  sparseGradients: readonly OwnedGradient[],
  indexByKey: ReadonlyMap<string, number>
): OwnedGradient[] {
  const result = manifest.map((parameter) => {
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

function createParameterIndex(
  manifest: readonly OptimizerSlotState[]
): Map<string, number> {
  const result = new Map<string, number>()
  for (let index = 0; index < manifest.length; index++) {
    const parameter = manifest[index]
    if (parameter == null) continue
    result.set(
      ownedParameterKey(parameter.ownerId, parameter.parameterId),
      index
    )
  }
  return result
}

function alignParameterValues(
  manifest: readonly OptimizerSlotState[],
  parameters: readonly OwnedParameterValue[]
): Float64Array {
  if (manifest.length !== parameters.length) {
    throw new Error(
      'AdamW owned-parameter manifest changed during optimization'
    )
  }
  const values = new Float64Array(manifest.length)
  for (let index = 0; index < manifest.length; index++) {
    const identity = manifest[index]
    const parameter = parameters[index]
    if (identity == null || parameter == null) {
      throw new Error('AdamW owned-parameter manifest is incomplete')
    }
    const expectedKey = ownedParameterKey(
      identity.ownerId,
      identity.parameterId
    )
    const actualKey = ownedParameterKey(
      parameter.ownerId,
      parameter.parameterId
    )
    if (expectedKey !== actualKey) {
      throw new Error(
        `AdamW owned-parameter manifest changed: expected ${expectedKey}, received ${actualKey}`
      )
    }
    values[index] = parameter.value
  }
  return values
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
  weight = 0,
  parameterValues?: Float64Array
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
  const normFactor = Math.sqrt(normSum)
  const rawGradientNorm = normScale === 0 ? 0 : normScale * normFactor
  const gradientNorm = Number.isFinite(rawGradientNorm)
    ? rawGradientNorm
    : MAX_FINITE
  const clipScale =
    state.config.clipGlobalNorm != null &&
    (rawGradientNorm > state.config.clipGlobalNorm ||
      !Number.isFinite(rawGradientNorm))
      ? state.config.clipGlobalNorm / normScale / normFactor
      : 1
  const clippedGradientNorm =
    clipScale < 1 && state.config.clipGlobalNorm != null
      ? state.config.clipGlobalNorm
      : gradientNorm
  const learningRate = learningRateAt(
    state.config.learningRate,
    state.updateStep
  )
  const nextUpdateStep = state.updateStep + 1

  const transformed: OwnedGradient[] = []
  const firstMoments =
    state.config.kind === 'adam' || state.config.kind === 'adamw'
      ? new Float64Array(identities.length)
      : undefined
  const secondMoments =
    state.config.kind === 'adam' ||
    state.config.kind === 'adamw' ||
    state.config.kind === 'rmsprop'
      ? new Float64Array(identities.length)
      : undefined
  const slotUpdateSteps =
    state.config.kind === 'adam' || state.config.kind === 'adamw'
      ? new Array<number>(identities.length)
      : undefined
  let decayedParameterCount = 0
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
    if (state.config.kind === 'adam' || state.config.kind === 'adamw') {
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
      const usesAdamArithmetic =
        state.config.kind === 'adam' || state.config.weightDecay === 0
      transformedValue = usesAdamArithmetic
        ? (learningRate * ownerScale * correctedFirst) /
          (Math.sqrt(correctedSecond) + state.config.epsilon)
        : correctedFirst / (Math.sqrt(correctedSecond) + state.config.epsilon)
    } else if (state.config.kind === 'rmsprop') {
      const secondMoment =
        state.config.rho * (state.slots[index]?.secondMoment ?? 0) +
        (1 - state.config.rho) * clipped * clipped
      if (secondMoments == null) {
        throw new Error('RMSprop optimizer moment buffer is missing')
      }
      secondMoments[index] = secondMoment
      transformedValue =
        clipped / Math.sqrt(secondMoment + state.config.epsilon)
    } else {
      transformedValue = clipped
    }
    if (
      state.config.kind === 'adamw' &&
      shouldDecayParameter(state.config, policy, slot.parameterId)
    ) {
      if (parameterValues == null) {
        throw new Error('AdamW optimizer parameter values are missing')
      }
      const decay =
        state.config.weightDecay * (parameterValues[index] as number)
      transformedValue += decay
      if (decay !== 0) decayedParameterCount++
    }
    if (
      state.config.kind !== 'adam' &&
      !(state.config.kind === 'adamw' && state.config.weightDecay === 0)
    ) {
      transformedValue *= learningRate * ownerScale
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
      ...(state.config.kind === 'adamw'
        ? {
            weightDecay: {
              coefficient: state.config.weightDecay,
              decayedParameterCount,
            },
          }
        : {}),
    },
    ...(firstMoments == null ? {} : { firstMoments }),
    ...(secondMoments == null ? {} : { secondMoments }),
    ...(slotUpdateSteps == null ? {} : { slotUpdateSteps }),
  }
}

function shouldDecayParameter(
  config: Extract<NormalizedOptimizerConfig, { kind: 'adamw' }>,
  policy: OwnerOptimizerPolicy | undefined,
  parameterId: OptimizerSlotState['parameterId']
): boolean {
  if (config.weightDecay === 0) return false
  const roles =
    policy?.weightDecayParameterRoles ?? config.weightDecayParameterRoles
  return roles.includes(parameterRole(parameterId))
}

function reduceSlotGradient(
  state: OptimizerState,
  gradients: readonly OwnedGradient[] | undefined,
  weight: number,
  contributionWeight: number,
  index: number
): number {
  const accumulated = state.slots[index]?.accumulatedGradient ?? 0
  const gradient = gradients?.[index]?.value ?? 0
  if (state.config.reduction === 'mean') {
    return saturatingSum(
      accumulated / contributionWeight,
      gradient * (weight / contributionWeight)
    )
  }
  return saturatingSum(accumulated, saturatingProduct(gradient, weight))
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
    slot.accumulatedGradient = saturatingSum(
      slot.accumulatedGradient,
      saturatingProduct(gradient.value, weight)
    )
  }
}

function saturatingProduct(left: number, right: number): number {
  const result = left * right
  if (Number.isFinite(result)) return result
  if (left === 0 || right === 0) return 0
  return Math.sign(left) === Math.sign(right) ? MAX_FINITE : -MAX_FINITE
}

function saturatingSum(left: number, right: number): number {
  const result = left + right
  if (Number.isFinite(result)) return result
  return result > 0 ? MAX_FINITE : -MAX_FINITE
}

function initializeSlots(
  state: OptimizerState,
  manifest: readonly OptimizerSlotState[]
): void {
  if (state.parameterSetInitialized) return
  state.slots = manifest.map(cloneSerializableSlot)
}

function normalizeConfig(config: OptimizerConfig): NormalizedOptimizerConfig {
  if (
    config == null ||
    (config.kind !== 'sgd' &&
      config.kind !== 'adam' &&
      config.kind !== 'adamw' &&
      config.kind !== 'rmsprop')
  ) {
    throw new TypeError(
      'Optimizer kind must be "sgd", "adam", "adamw", or "rmsprop"'
    )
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
  const ownerPolicies = normalizeOwnerPolicies(
    config.ownerPolicies ?? [],
    config.kind === 'adamw'
  )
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
  if (config.kind === 'rmsprop') {
    const rho = config.rho ?? DEFAULT_RHO
    const epsilon = config.epsilon ?? DEFAULT_EPSILON
    assertExclusiveProbability(rho, 'RMSprop rho')
    assertPositiveFinite(epsilon, 'RMSprop epsilon')
    return { ...base, kind: 'rmsprop', rho, epsilon }
  }
  const beta1 = config.beta1 ?? DEFAULT_BETA1
  const beta2 = config.beta2 ?? DEFAULT_BETA2
  const epsilon = config.epsilon ?? DEFAULT_EPSILON
  assertExclusiveProbability(beta1, 'Adam beta1')
  assertExclusiveProbability(beta2, 'Adam beta2')
  assertPositiveFinite(epsilon, 'Adam epsilon')
  if (config.kind === 'adam') {
    return { ...base, kind: 'adam', beta1, beta2, epsilon }
  }
  const weightDecay = config.weightDecay ?? DEFAULT_WEIGHT_DECAY
  assertNonnegativeFinite(weightDecay, 'AdamW weight decay')
  return {
    ...base,
    kind: 'adamw',
    beta1,
    beta2,
    epsilon,
    weightDecay,
    weightDecayParameterRoles: normalizeParameterRoles(
      config.weightDecayParameterRoles ?? ['weight'],
      'AdamW weight-decay parameter roles'
    ),
  }
}

function normalizeOwnerPolicies(
  policies: readonly OwnerOptimizerPolicy[],
  allowWeightDecayRoles: boolean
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
    if (policy.weightDecayParameterRoles != null && !allowWeightDecayRoles) {
      throw new Error(
        `Optimizer weight-decay parameter roles for ${key} require AdamW`
      )
    }
    result.push({
      ownerId: structuredClone(policy.ownerId),
      ...(policy.frozen == null ? {} : { frozen: policy.frozen }),
      ...(policy.learningRateScale == null
        ? {}
        : { learningRateScale: policy.learningRateScale }),
      ...(policy.weightDecayParameterRoles == null
        ? {}
        : {
            weightDecayParameterRoles: normalizeParameterRoles(
              policy.weightDecayParameterRoles,
              `Optimizer weight-decay parameter roles for ${key}`
            ),
          }),
    })
  }
  return result
}

function normalizeParameterRoles(
  roles: readonly ('weight' | 'bias')[],
  label: string
): ('weight' | 'bias')[] {
  const selected = new Set<'weight' | 'bias'>()
  for (const role of roles) {
    if (role !== 'weight' && role !== 'bias') {
      throw new TypeError(`${label} contains unsupported role ${String(role)}`)
    }
    selected.add(role)
  }
  return (['weight', 'bias'] as const).filter((role) => selected.has(role))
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

function validateAndCloneState(
  state: RestorableOptimizerState
): OptimizerState {
  const version: number = state.version
  if (version !== 1 && version !== OPTIMIZER_STATE_VERSION) {
    throw new Error(`Unsupported optimizer state version ${String(version)}`)
  }
  const configKind: string = state.config.kind
  if (version === 1 && configKind !== 'sgd' && configKind !== 'adam') {
    throw new Error(`Optimizer state version 1 does not support ${configKind}`)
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
  const usesFirstMoment =
    normalizedConfig.kind === 'adam' || normalizedConfig.kind === 'adamw'
  const usesSecondMoment =
    usesFirstMoment || normalizedConfig.kind === 'rmsprop'
  const slots = state.slots.map((slot) => {
    assertFinite(slot.accumulatedGradient, 'Optimizer accumulated gradient')
    assertFinite(slot.firstMoment, 'Optimizer first moment')
    assertFinite(slot.secondMoment, 'Optimizer second moment')
    if (slot.secondMoment < 0) {
      throw new Error('Optimizer second moment must be non-negative')
    }
    if (!usesFirstMoment && slot.firstMoment !== 0) {
      throw new Error(
        `${normalizedConfig.kind} optimizer state cannot contain first moments`
      )
    }
    if (!usesSecondMoment && slot.secondMoment !== 0) {
      throw new Error('SGD optimizer state cannot contain second moments')
    }
    const slotUpdateStep = usesFirstMoment
      ? (slot.updateStep ?? state.updateStep)
      : 0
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
