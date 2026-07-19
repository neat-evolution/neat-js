import { Activation, type Phenotype } from '@neat-evolution/core'
import { softmaxInto } from '@neat-evolution/ml-core/activation'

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
    const slice = values.subarray(group.start, group.end)
    softmaxInto(slice, slice)
  }
}
