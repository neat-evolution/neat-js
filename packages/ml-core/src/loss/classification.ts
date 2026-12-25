import type { CategoricalLossOptions, NumericVector } from './types.ts'

const DEFAULT_EPSILON = 1e-7

export function categoricalCrossEntropy(
  predicted: NumericVector,
  expected: NumericVector,
  options: CategoricalLossOptions = {}
): number {
  const epsilon = resolveEpsilon(options.epsilon)
  assertCategoricalInputs(
    predicted,
    expected,
    'Categorical cross-entropy',
    options.requireNormalizedTargets ?? true
  )
  let loss = 0
  for (let index = 0; index < predicted.length; index++) {
    const probability = probabilityAt(predicted, index, 'prediction')
    const target = probabilityAt(expected, index, 'target')
    const clipped = Math.min(1 - epsilon, Math.max(epsilon, probability))
    loss -= target * Math.log(clipped)
  }
  return loss
}

function assertCategoricalInputs(
  predicted: NumericVector,
  expected: NumericVector,
  label: string,
  requireNormalizedTargets: boolean
): void {
  assertAlignedNonempty(predicted, expected, label)
  let targetSum = 0
  for (let index = 0; index < predicted.length; index++) {
    probabilityAt(predicted, index, 'prediction')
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
