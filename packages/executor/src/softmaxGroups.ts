import { Activation, type Phenotype } from '@neat-evolution/core'

export interface SoftmaxGroup {
  start: number
  end: number
}

export const createSoftmaxGroups = (
  phenotype: Phenotype,
  inferredActivations: Activation[]
): SoftmaxGroup[] => {
  const explicitGroups = phenotype.outputActivationGroups
  if (explicitGroups != null) {
    const groups: SoftmaxGroup[] = []
    let start = 0
    for (const [count, activation] of explicitGroups) {
      if (!Number.isInteger(count) || count <= 0) {
        throw new Error(
          'Phenotype output activation group counts must be positive integers'
        )
      }
      const end = start + count
      if (end > phenotype.outputs.length) {
        throw new Error(
          'Phenotype output activation groups exceed output count'
        )
      }
      if (activation === Activation.Softmax) groups.push({ start, end })
      start = end
    }
    if (start !== phenotype.outputs.length) {
      throw new Error(
        'Phenotype output activation groups must cover all outputs'
      )
    }
    return groups
  }

  // Backward compatibility for hand-authored phenotypes without metadata.
  const groups: SoftmaxGroup[] = []
  let start = -1
  for (let i = 0; i < inferredActivations.length; i++) {
    if (inferredActivations[i] === Activation.Softmax) {
      if (start === -1) start = i
    } else if (start !== -1) {
      groups.push({ start, end: i })
      start = -1
    }
  }
  if (start !== -1) groups.push({ start, end: inferredActivations.length })
  return groups
}

/** Convert logits to probabilities independently for each explicit group. */
export const normalizeSoftmaxGroups = (
  values: Float64Array,
  groups: SoftmaxGroup[]
): void => {
  for (const group of groups) {
    let max = Number.NEGATIVE_INFINITY
    for (let i = group.start; i < group.end; i++) {
      max = Math.max(max, values[i] as number)
    }

    if (!Number.isFinite(max)) {
      const positiveInfinityCount = Array.from(
        values.subarray(group.start, group.end)
      ).filter((value) => value === Number.POSITIVE_INFINITY).length
      const probability =
        positiveInfinityCount > 0
          ? 1 / positiveInfinityCount
          : 1 / (group.end - group.start)
      for (let i = group.start; i < group.end; i++) {
        values[i] =
          positiveInfinityCount === 0 || values[i] === Number.POSITIVE_INFINITY
            ? probability
            : 0
      }
      continue
    }

    let sum = 0
    for (let i = group.start; i < group.end; i++) {
      const exponent = Math.exp((values[i] as number) - max)
      values[i] = exponent
      sum += exponent
    }
    for (let i = group.start; i < group.end; i++) {
      values[i] = (values[i] as number) / sum
    }
  }
}
