import type { NumericVector, ValueAndGradient } from './types.js'

export function meanSquaredError(
  predicted: NumericVector,
  expected: NumericVector
): number {
  assertAligned(predicted, expected, 'Mean squared error')
  if (predicted.length === 0) return 0
  let sum = 0
  for (let index = 0; index < predicted.length; index++) {
    const difference =
      finiteAt(predicted, index, 'predicted') -
      finiteAt(expected, index, 'expected')
    sum += difference * difference
  }
  return sum / predicted.length
}

export function meanSquaredErrorWithGradient(
  predicted: NumericVector,
  expected: NumericVector
): ValueAndGradient {
  const gradient = new Float64Array(predicted.length)
  return {
    value: meanSquaredErrorInto(predicted, expected, gradient),
    gradient,
  }
}

export function meanSquaredErrorInto(
  predicted: NumericVector,
  expected: NumericVector,
  gradient: Float64Array
): number {
  assertGradientShape(predicted, expected, gradient, 'Mean squared error')
  if (predicted.length === 0) return 0
  let sum = 0
  for (let index = 0; index < predicted.length; index++) {
    const difference =
      finiteAt(predicted, index, 'predicted') -
      finiteAt(expected, index, 'expected')
    sum += difference * difference
    gradient[index] = (2 * difference) / predicted.length
  }
  return sum / predicted.length
}

export function meanAbsoluteError(
  predicted: NumericVector,
  expected: NumericVector
): number {
  assertAligned(predicted, expected, 'Mean absolute error')
  if (predicted.length === 0) return 0
  let sum = 0
  for (let index = 0; index < predicted.length; index++) {
    sum += Math.abs(
      finiteAt(predicted, index, 'predicted') -
        finiteAt(expected, index, 'expected')
    )
  }
  return sum / predicted.length
}

export function meanAbsoluteErrorWithGradient(
  predicted: NumericVector,
  expected: NumericVector
): ValueAndGradient {
  const gradient = new Float64Array(predicted.length)
  assertGradientShape(predicted, expected, gradient, 'Mean absolute error')
  if (predicted.length === 0) return { value: 0, gradient }
  let sum = 0
  for (let index = 0; index < predicted.length; index++) {
    const difference =
      finiteAt(predicted, index, 'predicted') -
      finiteAt(expected, index, 'expected')
    sum += Math.abs(difference)
    gradient[index] = Math.sign(difference) / predicted.length
  }
  return { value: sum / predicted.length, gradient }
}

export function huber(
  predicted: NumericVector,
  expected: NumericVector,
  delta = 1
): number {
  return huberKernel(predicted, expected, delta)
}

export function huberWithGradient(
  predicted: NumericVector,
  expected: NumericVector,
  delta = 1
): ValueAndGradient {
  const gradient = new Float64Array(predicted.length)
  return {
    value: huberKernel(predicted, expected, delta, gradient),
    gradient,
  }
}

function huberKernel(
  predicted: NumericVector,
  expected: NumericVector,
  delta: number,
  gradient?: Float64Array
): number {
  assertPositiveFinite(delta, 'Huber delta')
  assertGradientShape(predicted, expected, gradient, 'Huber')
  if (predicted.length === 0) return 0
  let sum = 0
  for (let index = 0; index < predicted.length; index++) {
    const difference =
      finiteAt(predicted, index, 'predicted') -
      finiteAt(expected, index, 'expected')
    const absolute = Math.abs(difference)
    if (absolute <= delta) {
      sum += 0.5 * difference * difference
      if (gradient != null) {
        gradient[index] = difference / predicted.length
      }
    } else {
      sum += delta * (absolute - 0.5 * delta)
      if (gradient != null) {
        gradient[index] = (delta * Math.sign(difference)) / predicted.length
      }
    }
  }
  return sum / predicted.length
}

function assertAligned(
  left: NumericVector,
  right: NumericVector,
  label: string
): void {
  if (left.length !== right.length) {
    throw new Error(
      `${label} expected aligned vectors, received ${left.length} and ${right.length}`
    )
  }
}

function assertGradientShape(
  left: NumericVector,
  right: NumericVector,
  gradient: Float64Array | undefined,
  label: string
): void {
  assertAligned(left, right, label)
  if (gradient != null && gradient.length !== left.length) {
    throw new Error(
      `${label} expected ${left.length} gradients, received ${gradient.length}`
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
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${label} must be finite and positive`)
}
