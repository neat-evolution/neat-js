export function finiteNumberAt(
  values: ArrayLike<number>,
  index: number,
  label: string
): number {
  const value = values[index] as number
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} value ${index} must be finite`)
  }
  return value
}

export function copyFiniteNumbers(
  values: ArrayLike<number>,
  label: string
): number[] {
  const copy = new Array<number>(values.length)
  for (let index = 0; index < values.length; index++) {
    copy[index] = finiteNumberAt(values, index, label)
  }
  return copy
}
