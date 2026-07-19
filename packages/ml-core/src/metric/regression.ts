import { meanAbsoluteError, meanSquaredError } from '../loss/regression.js'
import type { NumericVector } from '../loss/types.js'

export { meanAbsoluteError, meanSquaredError }

/** Root mean squared error over aligned vectors. Empty vectors produce zero. */
export function rootMeanSquaredError(
  predicted: NumericVector,
  expected: NumericVector
): number {
  return Math.sqrt(meanSquaredError(predicted, expected))
}

/**
 * Percentage error expressed on a 0..100 scale. Expected values are clipped
 * away from zero using the same epsilon convention as Keras.
 */
export function meanAbsolutePercentageError(
  predicted: NumericVector,
  expected: NumericVector,
  epsilon = 1e-7
): number {
  assertAligned(predicted, expected, 'Mean absolute percentage error')
  assertPositiveFinite(epsilon, 'Mean absolute percentage error epsilon')
  if (predicted.length === 0) return 0
  let sum = 0
  for (let index = 0; index < predicted.length; index++) {
    const prediction = finiteAt(predicted, index, 'prediction')
    const target = finiteAt(expected, index, 'target')
    sum += Math.abs((target - prediction) / Math.max(Math.abs(target), epsilon))
  }
  return (100 * sum) / predicted.length
}

/**
 * `1 - Var(target - prediction) / Var(target)`. Constant and empty targets
 * produce zero because the ratio has no useful denominator.
 */
export function explainedVariance(
  predicted: NumericVector,
  expected: NumericVector
): number {
  assertAligned(predicted, expected, 'Explained variance')
  if (predicted.length === 0) return 0
  let targetMean = 0
  let residualMean = 0
  for (let index = 0; index < predicted.length; index++) {
    const prediction = finiteAt(predicted, index, 'prediction')
    const target = finiteAt(expected, index, 'target')
    targetMean += target
    residualMean += target - prediction
  }
  targetMean /= predicted.length
  residualMean /= predicted.length
  let targetVariance = 0
  let residualVariance = 0
  for (let index = 0; index < predicted.length; index++) {
    const prediction = predicted[index] as number
    const target = expected[index] as number
    const residual = target - prediction
    targetVariance += (target - targetMean) ** 2
    residualVariance += (residual - residualMean) ** 2
  }
  return targetVariance === 0 ? 0 : 1 - residualVariance / targetVariance
}

function assertAligned(
  predicted: NumericVector,
  expected: NumericVector,
  label: string
): void {
  if (predicted.length !== expected.length) {
    throw new Error(
      `${label} expected aligned vectors, received ${predicted.length} and ${expected.length}`
    )
  }
}

function finiteAt(values: NumericVector, index: number, label: string): number {
  const value = values[index] as number
  if (!Number.isFinite(value))
    throw new Error(`${label} ${index} must be finite`)
  return value
}

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be finite and positive`)
  }
}
