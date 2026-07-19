import { finiteNumberAt } from './finite.js'

export const mean = (values: ArrayLike<number>): number => {
  if (values.length === 0) return 0
  let sum = 0
  for (let index = 0; index < values.length; index++) {
    sum += finiteNumberAt(values, index, 'Mean')
  }
  return sum / values.length
}
