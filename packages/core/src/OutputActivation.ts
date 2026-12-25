import { Activation } from './Activation.ts'

/** A group of consecutive outputs sharing an activation function. */
export type OutputActivationGroup = readonly [
  count: number,
  activation: Activation,
]

/**
 * Output activation specification.
 * - Single Activation: all outputs share the same activation
 * - Array of groups: consecutive output groups with different activations
 *   e.g., [[3, Activation.Softmax], [1, Activation.Linear]]
 */
export type OutputActivationSpec = Activation | readonly OutputActivationGroup[]

/** Resolve a specification to explicit groups covering every output. */
export function resolveOutputActivationGroups(
  spec: OutputActivationSpec,
  outputCount: number
): OutputActivationGroup[] {
  if (!Number.isInteger(outputCount) || outputCount < 0) {
    throw new Error('Output count must be a non-negative integer')
  }
  if (outputCount === 0) return []
  if (typeof spec === 'string') return [[outputCount, spec]]
  if (spec.length === 0) {
    throw new Error('OutputActivationSpec array must not be empty')
  }

  const groups: OutputActivationGroup[] = []
  let assigned = 0
  for (const [count, activation] of spec) {
    if (!Number.isInteger(count) || count <= 0) {
      throw new Error(
        'Output activation group counts must be positive integers'
      )
    }
    if (assigned >= outputCount) break
    const resolvedCount = Math.min(count, outputCount - assigned)
    groups.push([resolvedCount, activation])
    assigned += resolvedCount
  }

  if (assigned < outputCount) {
    const lastActivation = spec[spec.length - 1]?.[1]
    if (lastActivation == null) {
      throw new Error('OutputActivationSpec array must not be empty')
    }
    const lastIndex = groups.length - 1
    const lastGroup = groups[lastIndex]
    if (lastGroup != null && lastGroup[1] === lastActivation) {
      groups[lastIndex] = [
        lastGroup[0] + outputCount - assigned,
        lastActivation,
      ]
    } else {
      groups.push([outputCount - assigned, lastActivation])
    }
  }

  return groups
}

/**
 * Throws when the activation of the outputs cannot work for a task. Softmax makes a group of outputs
 * add up to 1, so a group of one is always 1 and no network can learn anything.
 */
export function assertOutputActivation(
  option: string,
  spec: OutputActivationSpec,
  outputCount: number
): void {
  let index = 0
  for (const [count, activation] of resolveOutputActivationGroups(
    spec,
    outputCount
  )) {
    if (count === 1 && activation === Activation.Softmax) {
      throw new Error(
        `Output ${index} would always be 1, because \`${option}\` gives it a softmax of its own. Softmax needs two or more outputs. Set \`${option}\` in the genome options to another activation, such as Activation.Sigmoid.`
      )
    }
    index += count
  }
}

/** Resolve the activation for a specific output index. */
export function resolveOutputActivation(
  spec: OutputActivationSpec,
  outputIndex: number
): Activation {
  if (typeof spec === 'string') {
    return spec
  }
  let offset = 0
  for (const [count, activation] of spec) {
    if (outputIndex < offset + count) {
      return activation
    }
    offset += count
  }
  // Fallback: use the last group's activation
  const lastGroup = spec[spec.length - 1]
  if (lastGroup === undefined) {
    throw new Error('OutputActivationSpec array must not be empty')
  }
  return lastGroup[1]
}
