import { computeActionLogProbability } from './actionLogProbabilities.js'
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
    oldActionLogProbability: options.oldActionLogProbability,
    advantage: options.advantage,
    clipEpsilon: options.clipRange,
    ...(options.factorSizes == null
      ? {}
      : { factorSizes: options.factorSizes }),
    ...(options.errors == null ? {} : { errors: options.errors }),
  })
  const currentActionLogProbability = computeActionLogProbability(
    options.action,
    options.currentProbabilities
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
    const safeProbability = Math.max(probability, 1e-10)
    entropy -= probability * Math.log(safeProbability)
    if (options.entropyCoefficient !== 0) {
      policyGradient.errors[index] =
        (policyGradient.errors[index] as number) +
        options.entropyCoefficient * (Math.log(safeProbability) + 1)
    }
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

export function computeExplainedVariance(
  targets: Float64Array,
  predictions: Float64Array
): number {
  if (targets.length !== predictions.length) {
    throw new Error('Explained variance targets and predictions must align')
  }
  if (targets.length === 0) return 0
  let targetMean = 0
  let residualMean = 0
  for (let index = 0; index < targets.length; index++) {
    const target = targets[index] as number
    const prediction = predictions[index] as number
    assertFinite(target, `Explained variance target ${index}`)
    assertFinite(prediction, `Explained variance prediction ${index}`)
    targetMean += target
    residualMean += target - prediction
  }
  targetMean /= targets.length
  residualMean /= targets.length
  let targetVariance = 0
  let residualVariance = 0
  for (let index = 0; index < targets.length; index++) {
    const target = targets[index] as number
    const residual = target - (predictions[index] as number)
    targetVariance += (target - targetMean) ** 2
    residualVariance += (residual - residualMean) ** 2
  }
  if (targetVariance === 0) return 0
  return 1 - residualVariance / targetVariance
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
