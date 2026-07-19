import {
  computeActionLogProbability,
  computeActionLogProbabilityFromLogs,
} from './actionLogProbabilities.js'
import {
  computePPOPolicyGradient,
  type PPOPolicyGradientOptions,
} from './computePPOPolicyGradient.js'

export interface PPOLossTerms {
  total: number
  policy: number
  value: number
  entropy: number
}

export interface PPOSampleOptions
  extends Omit<PPOPolicyGradientOptions, 'clipEpsilon' | 'errors'> {
  currentValueEstimate: number
  oldValueEstimate: number
  returnTarget: number
  clipRange: number
  valueClipRange?: number
  entropyCoefficient: number
  valueLossCoefficient: number
  errors?: Float64Array
}

export interface PPOSampleResult {
  errors: Float64Array
  valueError: number
  ratio: number
  approximateKL: number
  clipFraction: 0 | 1
  policyClipped: boolean
  valueClipped: boolean
  loss: PPOLossTerms
}

/** Compute one output-space derivative and its standard PPO diagnostics. */
export function computePPOSample(options: PPOSampleOptions): PPOSampleResult {
  assertNonnegativeFinite(options.clipRange, 'PPO clip range')
  assertNonnegativeFinite(options.entropyCoefficient, 'PPO entropy coefficient')
  assertNonnegativeFinite(
    options.valueLossCoefficient,
    'PPO value loss coefficient'
  )
  if (options.valueClipRange != null) {
    assertNonnegativeFinite(options.valueClipRange, 'PPO value clip range')
  }
  assertFinite(options.advantage, 'PPO advantage')
  assertFinite(options.currentValueEstimate, 'PPO current value estimate')
  assertFinite(options.oldValueEstimate, 'PPO old value estimate')
  assertFinite(options.returnTarget, 'PPO return target')
  assertFinite(
    options.oldActionLogProbability,
    'PPO old action log probability'
  )

  const policyGradient = computePPOPolicyGradient({
    action: options.action,
    currentProbabilities: options.currentProbabilities,
    ...(options.currentLogProbabilities == null
      ? {}
      : { currentLogProbabilities: options.currentLogProbabilities }),
    oldActionLogProbability: options.oldActionLogProbability,
    advantage: options.advantage,
    clipEpsilon: options.clipRange,
    ...(options.factorSizes == null
      ? {}
      : { factorSizes: options.factorSizes }),
    ...(options.errors == null ? {} : { errors: options.errors }),
    ...(options.gradientSpace == null
      ? {}
      : { gradientSpace: options.gradientSpace }),
  })
  const currentActionLogProbability =
    options.currentLogProbabilities == null
      ? computeActionLogProbability(
          options.action,
          options.currentProbabilities
        )
      : computeActionLogProbabilityFromLogs(
          options.action,
          options.currentLogProbabilities
        )
  const logRatio = currentActionLogProbability - options.oldActionLogProbability
  const ratio = policyGradient.ratio
  const clippedRatio = Math.min(
    Math.max(ratio, 1 - options.clipRange),
    1 + options.clipRange
  )
  const policyLoss = Math.max(
    -ratio * options.advantage,
    -clippedRatio * options.advantage
  )

  let entropy = 0
  for (let index = 0; index < options.currentProbabilities.length; index++) {
    const probability = options.currentProbabilities[index] as number
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new Error(
        `PPO probability at index ${index} must be finite and between 0 and 1`
      )
    }
    const logProbability =
      options.currentLogProbabilities?.[index] ??
      Math.log(Math.max(probability, 1e-10))
    entropy -= probability * logProbability
    if (
      options.entropyCoefficient !== 0 &&
      options.gradientSpace !== 'softmax-logit'
    ) {
      policyGradient.errors[index] =
        (policyGradient.errors[index] as number) +
        options.entropyCoefficient * (logProbability + 1)
    }
  }
  if (
    options.entropyCoefficient !== 0 &&
    options.gradientSpace === 'softmax-logit'
  ) {
    addSoftmaxLogitEntropyGradient(
      policyGradient.errors,
      options.currentProbabilities,
      options.currentLogProbabilities,
      options.factorSizes,
      options.entropyCoefficient
    )
  }

  const ordinaryValueError = options.currentValueEstimate - options.returnTarget
  let selectedValueError = ordinaryValueError
  let selectedValueSquared = ordinaryValueError * ordinaryValueError
  let valueClipped = false
  if (options.valueClipRange != null) {
    const delta = options.currentValueEstimate - options.oldValueEstimate
    const clippedDelta = Math.min(
      Math.max(delta, -options.valueClipRange),
      options.valueClipRange
    )
    const clippedValue = options.oldValueEstimate + clippedDelta
    const clippedError = clippedValue - options.returnTarget
    const clippedSquared = clippedError * clippedError
    if (clippedSquared > selectedValueSquared) {
      selectedValueSquared = clippedSquared
      selectedValueError = delta === clippedDelta ? clippedError : 0
      valueClipped = true
    }
  }

  const valueLoss = 0.5 * options.valueLossCoefficient * selectedValueSquared
  const valueError = options.valueLossCoefficient * selectedValueError
  const loss: PPOLossTerms = {
    policy: policyLoss,
    value: valueLoss,
    entropy,
    total: policyLoss + valueLoss - options.entropyCoefficient * entropy,
  }
  for (const [label, value] of Object.entries(loss)) {
    assertFinite(value, `PPO ${label} loss`)
  }
  const approximateKL = ratio - 1 - logRatio
  assertFinite(approximateKL, 'PPO approximate KL')

  return {
    errors: policyGradient.errors,
    valueError,
    ratio,
    approximateKL,
    clipFraction: Math.abs(ratio - 1) > options.clipRange ? 1 : 0,
    policyClipped: policyGradient.clipped,
    valueClipped,
    loss,
  }
}

function addSoftmaxLogitEntropyGradient(
  errors: Float64Array,
  probabilities: Float64Array,
  suppliedLogProbabilities: Float64Array | undefined,
  factorSizes: readonly number[] | undefined,
  coefficient: number
): void {
  const sizes = factorSizes ?? [probabilities.length]
  let offset = 0
  for (const size of sizes) {
    let meanLogTerm = 0
    for (let localIndex = 0; localIndex < size; localIndex++) {
      const index = offset + localIndex
      const probability = probabilities[index] as number
      const logProbability =
        suppliedLogProbabilities?.[index] ??
        Math.log(Math.max(probability, 1e-10))
      meanLogTerm += probability * (logProbability + 1)
    }
    for (let localIndex = 0; localIndex < size; localIndex++) {
      const index = offset + localIndex
      const probability = probabilities[index] as number
      const logProbability =
        suppliedLogProbabilities?.[index] ??
        Math.log(Math.max(probability, 1e-10))
      errors[index] =
        (errors[index] as number) +
        coefficient * probability * (logProbability + 1 - meanLogTerm)
    }
    offset += size
  }
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} must be finite`)
  }
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be finite and non-negative`)
  }
}
