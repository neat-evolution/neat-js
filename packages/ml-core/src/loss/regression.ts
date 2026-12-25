import type { NumericVector } from './types.js'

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

function finiteAt(values: NumericVector, index: number, label: string): number {
  const value = values[index] as number
  if (!Number.isFinite(value))
    throw new Error(`${label} ${index} must be finite`)
  return value
}
