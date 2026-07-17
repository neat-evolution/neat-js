import type { StaticExecutor } from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import {
  createOptimizer,
  type OptimizerConfig,
  type OptimizerUpdateMetrics,
} from '@neat-evolution/optimizer'
import type { PartialEvaluationContext } from '../runtime/EnvironmentRuntimeOptions.js'
import {
  type LearningInheritance,
  resolveLearningInheritance,
} from '../runtime/LearningInheritance.js'
import {
  LEARNER_UPDATE_METRIC,
  LEARNER_UPDATE_METRICS_VERSION,
  type LearnerUpdateMetrics,
} from '../trainer/LearnerUpdateMetrics.js'
import type {
  Trainer,
  TrainerFactory,
  TrainerFactoryOptions,
} from '../trainer/TrainerFactory.js'
import type { TrainingData } from '../trainer/TrainingData.js'

export interface BackpropTrainerFactoryOptions extends TrainerFactoryOptions {
  optimizer: OptimizerConfig
  epochs: number
  inheritance?: LearningInheritance
}

function isBackpropTrainerFactoryOptions(
  options: TrainerFactoryOptions
): options is BackpropTrainerFactoryOptions {
  return (
    'optimizer' in options &&
    typeof options.optimizer === 'object' &&
    options.optimizer !== null &&
    'epochs' in options &&
    typeof options.epochs === 'number'
  )
}

/**
 * Trainer factory for backprop-based supervised training.
 *
 * Creates a Trainer that runs a forward/backward loop on a trainable
 * executor. One optimizer persists for this evaluation lifetime and is not
 * inherited into the genome. Schedules Lamarckian parameter writeback via
 * context.
 */
export const createAgent: TrainerFactory = (
  executor: StaticExecutor,
  trainerOptions: TrainerFactoryOptions,
  context?: PartialEvaluationContext
) => {
  if (!isTrainableExecutor(executor)) {
    throw new Error('Backprop trainer factory requires a TrainableExecutor')
  }
  if (!isBackpropTrainerFactoryOptions(trainerOptions)) {
    throw new Error('Backprop trainer factory requires { optimizer, epochs }')
  }

  const { optimizer: optimizerConfig, epochs } = trainerOptions
  const inheritance = resolveLearningInheritance(trainerOptions.inheritance)
  if (!Number.isSafeInteger(epochs) || epochs <= 0) {
    throw new Error('Backprop trainer epochs must be a positive integer')
  }
  const optimizer = createOptimizer(optimizerConfig)
  const learnerUpdates: LearnerUpdateMetrics[] = []
  let pendingSamples = 0
  let pendingLoss = 0

  const recordUpdate = (optimizerMetrics: OptimizerUpdateMetrics): void => {
    const update: LearnerUpdateMetrics = {
      version: LEARNER_UPDATE_METRICS_VERSION,
      learner: 'supervised-backprop',
      samples: pendingSamples,
      loss: {
        total: pendingSamples === 0 ? 0 : pendingLoss / pendingSamples,
      },
      optimizer: optimizerMetrics,
    }
    learnerUpdates.push(update)
    if (context?.stats?.wants(LEARNER_UPDATE_METRIC) === true) {
      context.stats.record(LEARNER_UPDATE_METRIC, update)
    }
    pendingSamples = 0
    pendingLoss = 0
  }

  if (inheritance === 'lamarckian' && context != null) {
    context.scheduleWriteback?.(executor)
  }

  const trainer: Trainer = {
    train(data: TrainingData): void {
      for (let epoch = 0; epoch < epochs; epoch++) {
        for (let s = 0; s < data.count; s++) {
          const input = data.inputs[s]
          const target = data.targets[s]
          if (input === undefined || target === undefined) {
            continue
          }
          const output = executor.forward(input)
          const errors = new Float64Array(output.length)
          let sampleLoss = 0
          for (let j = 0; j < output.length; j++) {
            errors[j] = (output[j] as number) - (target[j] as number)
            sampleLoss += 0.5 * (errors[j] as number) ** 2
          }
          executor.accumulateBackward(errors)
          pendingSamples++
          pendingLoss += sampleLoss / Math.max(1, output.length)
          const metrics = optimizer.update(executor)
          if (metrics != null) recordUpdate(metrics)
        }
      }
      const tailMetrics = optimizer.flush(executor)
      if (tailMetrics != null) recordUpdate(tailMetrics)
      context?.recordTelemetry?.(executor, 'learner-updates', [
        ...learnerUpdates,
      ])
    },
  }

  return trainer
}

export default createAgent
