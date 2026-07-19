import { copyFiniteNumbers } from './finite.js'

export interface Summary {
  count: number
  min: number
  max: number
  mean: number
  median: number
  variance: number
  standardDeviation: number
}

export const summary = (values: ArrayLike<number>): Summary => {
  if (values.length === 0) {
    return {
      count: 0,
      min: 0,
      max: 0,
      mean: 0,
      median: 0,
      variance: 0,
      standardDeviation: 0,
    }
  }

  const sorted = copyFiniteNumbers(values, 'Summary').sort((a, b) => a - b)
  let sum = 0
  for (const value of sorted) sum += value
  const average = sum / sorted.length
  let squaredDeviation = 0
  for (const value of sorted) squaredDeviation += (value - average) ** 2
  const populationVariance = squaredDeviation / sorted.length
  const middle = Math.floor(sorted.length / 2)
  const medianValue =
    sorted.length % 2 === 0
      ? ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2
      : (sorted[middle] as number)

  return {
    count: sorted.length,
    min: sorted[0] as number,
    max: sorted[sorted.length - 1] as number,
    mean: average,
    median: medianValue,
    variance: populationVariance,
    standardDeviation: Math.sqrt(populationVariance),
  }
}
