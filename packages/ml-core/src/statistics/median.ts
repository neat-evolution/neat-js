import { copyFiniteNumbers } from './finite.js'

export const median = (values: ArrayLike<number>): number => {
  if (values.length === 0) return 0
  const sorted = copyFiniteNumbers(values, 'Median').sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
  }
  return sorted[mid] ?? 0
}
