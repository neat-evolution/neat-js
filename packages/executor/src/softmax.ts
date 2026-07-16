import { normalizeSoftmaxGroups } from './softmaxGroups.js'

export const softmax = (
  values: number[],
  isAlreadyExponentiated = false
): number[] => {
  if (!Array.isArray(values)) {
    throw new Error('Input must be an array')
  }
  if (values.length === 0) {
    return []
  }

  if (!isAlreadyExponentiated) {
    const probabilities = Float64Array.from(values)
    normalizeSoftmaxGroups(probabilities, [
      { start: 0, end: probabilities.length },
    ])
    return Array.from(probabilities)
  }

  const probabilities = new Array<number>(values.length)
  let sumOfExponents = 0

  for (let i = 0; i < values.length; i++) {
    const exponentiatedValue = values[i] ?? 0
    probabilities[i] = exponentiatedValue
    sumOfExponents += exponentiatedValue
  }

  if (sumOfExponents === 0) {
    probabilities.fill(0)
    return probabilities
  }

  for (let i = 0; i < probabilities.length; i++) {
    probabilities[i] = (probabilities[i] ?? 0) / sumOfExponents
  }

  return probabilities
}
