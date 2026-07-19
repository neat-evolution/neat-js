import { logSoftmax, logSoftmaxInto, sigmoid } from '../activation/index.js'
import type {
  CategoricalLossOptions,
  NumericVector,
  ProbabilityLossOptions,
  ValueAndGradient,
} from './types.js'

const DEFAULT_EPSILON = 1e-7

export function binaryCrossEntropy(
  predicted: NumericVector,
  expected: NumericVector,
  options: ProbabilityLossOptions = {}
): number {
  return binaryCrossEntropyKernel(predicted, expected, undefined, options)
}

export function binaryCrossEntropyWithGradient(
  predicted: NumericVector,
  expected: NumericVector,
  options: ProbabilityLossOptions = {}
): ValueAndGradient {
  const gradient = new Float64Array(predicted.length)
  return {
    value: binaryCrossEntropyKernel(predicted, expected, gradient, options),
    gradient,
  }
}

function binaryCrossEntropyKernel(
  predicted: NumericVector,
  expected: NumericVector,
  gradient: Float64Array | undefined,
  options: ProbabilityLossOptions
): number {
  const epsilon = resolveEpsilon(options.epsilon)
  assertAlignedNonempty(predicted, expected, 'Binary cross-entropy')
  assertOptionalGradient(predicted, gradient, 'Binary cross-entropy')
  let loss = 0
  for (let index = 0; index < predicted.length; index++) {
    const probability = probabilityAt(predicted, index, 'prediction')
    const target = probabilityAt(expected, index, 'target')
    const clipped = Math.min(1 - epsilon, Math.max(epsilon, probability))
    loss -= target * Math.log(clipped) + (1 - target) * Math.log1p(-clipped)
    if (gradient != null) {
      gradient[index] =
        (clipped - target) / (clipped * (1 - clipped)) / predicted.length
    }
  }
  return loss / predicted.length
}

export function binaryCrossEntropyFromLogits(
  logits: NumericVector,
  expected: NumericVector
): number {
  return binaryCrossEntropyFromLogitsKernel(logits, expected)
}

export function binaryCrossEntropyFromLogitsWithGradient(
  logits: NumericVector,
  expected: NumericVector
): ValueAndGradient {
  const gradient = new Float64Array(logits.length)
  return {
    value: binaryCrossEntropyFromLogitsKernel(logits, expected, gradient),
    gradient,
  }
}

function binaryCrossEntropyFromLogitsKernel(
  logits: NumericVector,
  expected: NumericVector,
  gradient?: Float64Array
): number {
  assertAlignedNonempty(logits, expected, 'Binary cross-entropy logits')
  assertOptionalGradient(logits, gradient, 'Binary cross-entropy logits')
  let loss = 0
  for (let index = 0; index < logits.length; index++) {
    const logit = finiteAt(logits, index, 'logit')
    const target = probabilityAt(expected, index, 'target')
    loss +=
      Math.max(logit, 0) -
      logit * target +
      Math.log1p(Math.exp(-Math.abs(logit)))
    if (gradient != null) {
      gradient[index] = (sigmoid(logit) - target) / logits.length
    }
  }
  return loss / logits.length
}

export function categoricalCrossEntropyInto(
  predicted: NumericVector,
  expected: NumericVector,
  gradient: Float64Array,
  options: CategoricalLossOptions = {}
): number {
  return categoricalCrossEntropyKernel(predicted, expected, gradient, options)
}

export function categoricalCrossEntropy(
  predicted: NumericVector,
  expected: NumericVector,
  options: CategoricalLossOptions = {}
): number {
  return categoricalCrossEntropyKernel(predicted, expected, undefined, options)
}

function categoricalCrossEntropyKernel(
  predicted: NumericVector,
  expected: NumericVector,
  gradient: Float64Array | undefined,
  options: CategoricalLossOptions
): number {
  const epsilon = resolveEpsilon(options.epsilon)
  assertCategoricalInputs(
    predicted,
    expected,
    gradient,
    'Categorical cross-entropy',
    true,
    options.requireNormalizedTargets ?? true
  )
  let loss = 0
  for (let index = 0; index < predicted.length; index++) {
    const probability = probabilityAt(predicted, index, 'prediction')
    const target = probabilityAt(expected, index, 'target')
    const clipped = Math.min(1 - epsilon, Math.max(epsilon, probability))
    loss -= target * Math.log(clipped)
    if (gradient != null) {
      gradient[index] = target === 0 ? 0 : -target / clipped
    }
  }
  return loss
}

export function categoricalCrossEntropyWithGradient(
  predicted: NumericVector,
  expected: NumericVector,
  options: CategoricalLossOptions = {}
): ValueAndGradient {
  const gradient = new Float64Array(predicted.length)
  return {
    value: categoricalCrossEntropyInto(predicted, expected, gradient, options),
    gradient,
  }
}

export function categoricalCrossEntropyFromLogits(
  logits: NumericVector,
  expected: NumericVector
): number {
  return categoricalCrossEntropyFromLogitsKernel(logits, expected)
}

export function categoricalCrossEntropyFromLogitsWithGradient(
  logits: NumericVector,
  expected: NumericVector
): ValueAndGradient {
  const gradient = new Float64Array(logits.length)
  return {
    value: categoricalCrossEntropyFromLogitsKernel(logits, expected, gradient),
    gradient,
  }
}

function categoricalCrossEntropyFromLogitsKernel(
  logits: NumericVector,
  expected: NumericVector,
  gradient?: Float64Array
): number {
  assertCategoricalInputs(
    logits,
    expected,
    gradient,
    'Categorical cross-entropy logits',
    false,
    true
  )
  const logProbabilities = new Float64Array(logits.length)
  logSoftmaxInto(logits, logProbabilities)
  let loss = 0
  for (let index = 0; index < logits.length; index++) {
    const target = expected[index] as number
    const logProbability = logProbabilities[index] as number
    loss -= target * logProbability
    if (gradient != null) {
      gradient[index] = Math.exp(logProbability) - target
    }
  }
  return loss
}

export function sparseCategoricalCrossEntropy(
  predicted: NumericVector,
  expectedIndex: number,
  options: ProbabilityLossOptions = {}
): number {
  assertCategoryIndex(expectedIndex, predicted.length)
  const epsilon = resolveEpsilon(options.epsilon)
  const probability = probabilityAt(predicted, expectedIndex, 'prediction')
  return -Math.log(Math.min(1 - epsilon, Math.max(epsilon, probability)))
}

export function sparseCategoricalCrossEntropyWithGradient(
  predicted: NumericVector,
  expectedIndex: number,
  options: ProbabilityLossOptions = {}
): ValueAndGradient {
  assertCategoryIndex(expectedIndex, predicted.length)
  const expected = new Float64Array(predicted.length)
  expected[expectedIndex] = 1
  return categoricalCrossEntropyWithGradient(predicted, expected, options)
}

export function sparseCategoricalCrossEntropyFromLogits(
  logits: NumericVector,
  expectedIndex: number
): number {
  assertCategoryIndex(expectedIndex, logits.length)
  const logProbabilities = logSoftmax(logits)
  return -(logProbabilities[expectedIndex] as number)
}

export function sparseCategoricalCrossEntropyFromLogitsWithGradient(
  logits: NumericVector,
  expectedIndex: number
): ValueAndGradient {
  assertCategoryIndex(expectedIndex, logits.length)
  const expected = new Float64Array(logits.length)
  expected[expectedIndex] = 1
  return categoricalCrossEntropyFromLogitsWithGradient(logits, expected)
}

export function kullbackLeiblerDivergence(
  predicted: NumericVector,
  expected: NumericVector,
  options: ProbabilityLossOptions = {}
): number {
  return kullbackLeiblerDivergenceKernel(
    predicted,
    expected,
    undefined,
    options
  )
}

export function kullbackLeiblerDivergenceWithGradient(
  predicted: NumericVector,
  expected: NumericVector,
  options: ProbabilityLossOptions = {}
): ValueAndGradient {
  const gradient = new Float64Array(predicted.length)
  return {
    value: kullbackLeiblerDivergenceKernel(
      predicted,
      expected,
      gradient,
      options
    ),
    gradient,
  }
}

function kullbackLeiblerDivergenceKernel(
  predicted: NumericVector,
  expected: NumericVector,
  gradient: Float64Array | undefined,
  options: ProbabilityLossOptions
): number {
  const epsilon = resolveEpsilon(options.epsilon)
  assertCategoricalInputs(
    predicted,
    expected,
    gradient,
    'KL divergence',
    true,
    true
  )
  let loss = 0
  for (let index = 0; index < predicted.length; index++) {
    const probability = Math.max(epsilon, predicted[index] as number)
    const target = expected[index] as number
    if (target === 0) continue
    loss += target * (Math.log(target) - Math.log(probability))
    if (gradient != null) gradient[index] = -target / probability
  }
  return loss
}

function assertOptionalGradient(
  values: NumericVector,
  gradient: Float64Array | undefined,
  label: string
): void {
  if (gradient != null && gradient.length !== values.length) {
    throw new Error(
      `${label} expected ${values.length} gradients, received ${gradient.length}`
    )
  }
}

function assertCategoricalInputs(
  predicted: NumericVector,
  expected: NumericVector,
  gradient: Float64Array | undefined,
  label: string,
  validatePredictions: boolean,
  requireNormalizedTargets: boolean
): void {
  assertAlignedNonempty(predicted, expected, label)
  if (gradient != null && gradient.length !== predicted.length) {
    throw new Error(
      `${label} expected ${predicted.length} gradients, received ${gradient.length}`
    )
  }
  let targetSum = 0
  for (let index = 0; index < predicted.length; index++) {
    if (validatePredictions) probabilityAt(predicted, index, 'prediction')
    else finiteAt(predicted, index, 'logit')
    targetSum += probabilityAt(expected, index, 'target')
  }
  if (requireNormalizedTargets && Math.abs(targetSum - 1) > 1e-9) {
    throw new Error(`${label} targets must sum to 1, received ${targetSum}`)
  }
}

function assertAlignedNonempty(
  left: NumericVector,
  right: NumericVector,
  label: string
): void {
  if (left.length === 0 || left.length !== right.length) {
    throw new Error(
      `${label} expected matching non-empty vectors, received ${left.length} and ${right.length}`
    )
  }
}

function assertCategoryIndex(index: number, length: number): void {
  if (!Number.isSafeInteger(index) || index < 0 || index >= length) {
    throw new RangeError(`Category index ${index} is outside [0, ${length})`)
  }
}

function probabilityAt(
  values: NumericVector,
  index: number,
  label: string
): number {
  const value = finiteAt(values, index, label)
  if (value < 0 || value > 1)
    throw new RangeError(`${label} ${index} must be between 0 and 1`)
  return value
}

function finiteAt(values: NumericVector, index: number, label: string): number {
  const value = values[index] as number
  if (!Number.isFinite(value))
    throw new Error(`${label} ${index} must be finite`)
  return value
}

function resolveEpsilon(value: number | undefined): number {
  const epsilon = value ?? DEFAULT_EPSILON
  if (!Number.isFinite(epsilon) || epsilon <= 0 || epsilon >= 0.5) {
    throw new RangeError('Loss epsilon must be between 0 and 0.5')
  }
  return epsilon
}
