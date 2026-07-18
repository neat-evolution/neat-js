import type { LossConfig } from '../trainer/TrainingData.js'

const DEFAULT_CROSS_ENTROPY_EPSILON = 1e-7

export interface SupervisedLossResult {
  loss: number
  outputGradients: Float64Array
}

/** Compute one sample's scalar loss and derivative with respect to outputs. */
export function supervisedLoss(
  config: LossConfig,
  outputs: Float64Array,
  targets: number[] | Float64Array
): SupervisedLossResult {
  if (outputs.length === 0 || outputs.length !== targets.length) {
    throw new Error(
      `Supervised loss expected matching non-empty outputs and targets, received ${outputs.length} and ${targets.length}`
    )
  }
  switch (config.kind) {
    case 'mean-squared-error':
      return meanSquaredError(outputs, targets)
    case 'categorical-cross-entropy':
      return categoricalCrossEntropy(config, outputs, targets)
  }
}

function meanSquaredError(
  outputs: Float64Array,
  targets: number[] | Float64Array
): SupervisedLossResult {
  const outputGradients = new Float64Array(outputs.length)
  let loss = 0
  for (let index = 0; index < outputs.length; index++) {
    const output = outputs[index] as number
    const target = targets[index] as number
    assertFinite(output, `output ${index}`)
    assertFinite(target, `target ${index}`)
    const difference = output - target
    loss += difference * difference
    outputGradients[index] = (2 * difference) / outputs.length
  }
  return { loss: loss / outputs.length, outputGradients }
}

function categoricalCrossEntropy(
  config: Extract<LossConfig, { kind: 'categorical-cross-entropy' }>,
  outputs: Float64Array,
  targets: number[] | Float64Array
): SupervisedLossResult {
  const epsilon = config.epsilon ?? DEFAULT_CROSS_ENTROPY_EPSILON
  if (!Number.isFinite(epsilon) || epsilon <= 0 || epsilon >= 0.5) {
    throw new RangeError(
      'Categorical cross-entropy epsilon must be between 0 and 0.5'
    )
  }
  const outputGradients = new Float64Array(outputs.length)
  let targetSum = 0
  let loss = 0
  for (let index = 0; index < outputs.length; index++) {
    const output = outputs[index] as number
    const target = targets[index] as number
    assertFinite(output, `output ${index}`)
    assertFinite(target, `target ${index}`)
    if (output < 0 || output > 1) {
      throw new RangeError(
        `Categorical cross-entropy output ${index} must be between 0 and 1`
      )
    }
    if (target < 0 || target > 1) {
      throw new RangeError(
        `Categorical cross-entropy target ${index} must be between 0 and 1`
      )
    }
    targetSum += target
    const probability = Math.min(1 - epsilon, Math.max(epsilon, output))
    loss -= target * Math.log(probability)
    outputGradients[index] = target === 0 ? 0 : -target / probability
  }
  if (Math.abs(targetSum - 1) > 1e-9) {
    throw new Error(
      `Categorical cross-entropy targets must sum to 1, received ${targetSum}`
    )
  }
  return { loss, outputGradients }
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`Supervised loss ${label} must be finite`)
  }
}
