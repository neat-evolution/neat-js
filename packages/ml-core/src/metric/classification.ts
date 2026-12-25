import type { NumericVector } from '../loss/types.js'

/** Fraction of aligned binary predictions matching targets at a threshold. */
export function binaryAccuracy(
  predicted: NumericVector,
  expected: NumericVector,
  threshold = 0.5
): number {
  assertAligned(predicted, expected, 'Binary accuracy')
  assertFinite(threshold, 'Binary accuracy threshold')
  if (predicted.length === 0) return 0
  let correct = 0
  for (let index = 0; index < predicted.length; index++) {
    const prediction = finiteAt(predicted, index, 'prediction') >= threshold
    const target = finiteAt(expected, index, 'target') >= threshold
    if (prediction === target) correct++
  }
  return correct / predicted.length
}

/** One-hot categorical accuracy for one sample. */
export function categoricalAccuracy(
  predicted: NumericVector,
  expected: NumericVector
): number {
  assertAlignedNonempty(predicted, expected, 'Categorical accuracy')
  return argmax(predicted, 'prediction') === argmax(expected, 'target') ? 1 : 0
}

function argmax(values: NumericVector, label: string): number {
  let bestIndex = 0
  let bestValue = finiteAt(values, 0, label)
  for (let index = 1; index < values.length; index++) {
    const value = finiteAt(values, index, label)
    if (value > bestValue) {
      bestIndex = index
      bestValue = value
    }
  }
  return bestIndex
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

function assertAlignedNonempty(
  predicted: NumericVector,
  expected: NumericVector,
  label: string
): void {
  assertAligned(predicted, expected, label)
  if (predicted.length === 0) throw new Error(`${label} requires a category`)
}

function finiteAt(values: NumericVector, index: number, label: string): number {
  const value = values[index] as number
  assertFinite(value, `${label} ${index}`)
  return value
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite`)
}
