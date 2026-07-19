export type NumericVector = ArrayLike<number>

export function softmax(values: NumericVector): Float64Array {
  const output = new Float64Array(values.length)
  softmaxInto(values, output)
  return output
}

export function softmaxInto(values: NumericVector, output: Float64Array): void {
  assertMatchingOutput(values, output, 'Softmax')
  if (values.length === 0) return
  const positiveInfinities = countPositiveInfinities(values)
  if (positiveInfinities > 0) {
    const probability = 1 / positiveInfinities
    for (let index = 0; index < values.length; index++) {
      output[index] =
        values[index] === Number.POSITIVE_INFINITY ? probability : 0
    }
    return
  }
  let maximum = Number.NEGATIVE_INFINITY
  for (let index = 0; index < values.length; index++) {
    const value = values[index] as number
    assertNotNaN(value, `Softmax input ${index}`)
    maximum = Math.max(maximum, value)
  }
  if (maximum === Number.NEGATIVE_INFINITY) {
    output.fill(1 / values.length)
    return
  }
  let sum = 0
  for (let index = 0; index < values.length; index++) {
    const exponent = Math.exp((values[index] as number) - maximum)
    output[index] = exponent
    sum += exponent
  }
  for (let index = 0; index < values.length; index++) {
    output[index] = (output[index] as number) / sum
  }
}

function countPositiveInfinities(values: NumericVector): number {
  let count = 0
  for (let index = 0; index < values.length; index++) {
    const value = values[index] as number
    assertNotNaN(value, `Activation input ${index}`)
    if (value === Number.POSITIVE_INFINITY) count++
  }
  return count
}

function assertMatchingOutput(
  values: NumericVector,
  output: Float64Array,
  label: string
): void {
  if (values.length !== output.length) {
    throw new Error(
      `${label} expected ${values.length} output values, received ${output.length}`
    )
  }
}

function assertNotNaN(value: number, label: string): void {
  if (Number.isNaN(value)) throw new Error(`${label} must not be NaN`)
}
