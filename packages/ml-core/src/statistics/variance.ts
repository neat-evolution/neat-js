import { mean } from './mean.js'

export const variance = (values: ArrayLike<number>): number => {
  if (values.length === 0) return 0
  const avg = mean(values)
  let sum = 0
  for (let index = 0; index < values.length; index++) {
    sum += ((values[index] as number) - avg) ** 2
  }
  return sum / values.length
}

export const standardDeviation = (values: ArrayLike<number>): number => {
  return Math.sqrt(variance(values))
}
