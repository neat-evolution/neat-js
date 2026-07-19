import { finiteNumberAt } from './finite.js'

export const variance = (values: ArrayLike<number>): number => {
  if (values.length === 0) return 0
  let average = 0
  let squaredDeviation = 0
  for (let index = 0; index < values.length; index++) {
    const value = finiteNumberAt(values, index, 'Variance')
    const count = index + 1
    const delta = value - average
    average += delta / count
    squaredDeviation += delta * (value - average)
  }
  return squaredDeviation / values.length
}

export const standardDeviation = (values: ArrayLike<number>): number => {
  return Math.sqrt(variance(values))
}
