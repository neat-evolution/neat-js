import {
  categoricalCrossEntropyInto,
  meanSquaredErrorInto,
} from '@neat-evolution/ml-core/loss'
import type { LossConfig } from '../trainer/TrainingData.js'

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
  const outputGradients = new Float64Array(outputs.length)
  const loss = supervisedLossInto(config, outputs, targets, outputGradients)
  return { loss, outputGradients }
}

/**
 * Compute one sample's loss into caller-owned gradient storage.
 *
 * Training loops should prefer this form so one gradient buffer can be reused
 * across the complete evaluation lifetime.
 */
export function supervisedLossInto(
  config: LossConfig,
  outputs: Float64Array,
  targets: number[] | Float64Array,
  outputGradients: Float64Array
): number {
  if (outputs.length === 0 || outputs.length !== targets.length) {
    throw new Error(
      `Supervised loss expected matching non-empty outputs and targets, received ${outputs.length} and ${targets.length}`
    )
  }
  if (outputGradients.length !== outputs.length) {
    throw new Error(
      `Supervised loss expected ${outputs.length} output gradients, received ${outputGradients.length}`
    )
  }
  switch (config.kind) {
    case 'mean-squared-error':
      return meanSquaredErrorInto(outputs, targets, outputGradients)
    case 'categorical-cross-entropy':
      return categoricalCrossEntropyInto(
        outputs,
        targets,
        outputGradients,
        config.epsilon == null ? {} : { epsilon: config.epsilon }
      )
  }
}
