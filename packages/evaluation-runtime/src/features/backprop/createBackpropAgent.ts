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
  BACKPROP_LEARNER_SUMMARY_TELEMETRY,
  BACKPROP_LEARNER_SUMMARY_VERSION,
  type BackpropLearnerSummary,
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
import { supervisedLossInto } from './supervisedLoss.js'

export interface BackpropTrainerFactoryOptions extends TrainerFactoryOptions {
  optimizer: OptimizerConfig
  epochs: number
  /** Examples accumulated before one optimizer update. Defaults to full-batch. */
  batchSize?: number
  /** Dataset environments may use this to choose canonical learned fitness. */
  selectionSplit?: 'training' | 'validation'
  /** Retain per-update telemetry only when explicitly requested. */
  telemetry?: 'summary' | 'updates'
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
 * context only when training changed owned parameter content.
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
  if (
    trainerOptions.batchSize != null &&
    (!Number.isSafeInteger(trainerOptions.batchSize) ||
      trainerOptions.batchSize <= 0)
  ) {
    throw new Error('Backprop trainer batchSize must be a positive integer')
  }
  if (
    trainerOptions.telemetry != null &&
    trainerOptions.telemetry !== 'summary' &&
    trainerOptions.telemetry !== 'updates'
  ) {
    throw new Error('Backprop trainer telemetry must be "summary" or "updates"')
  }
  const optimizer = createOptimizer(optimizerConfig)
  const learnerUpdates: LearnerUpdateMetrics[] | undefined =
    trainerOptions.telemetry === 'updates' ? [] : undefined
  let pendingSamples = 0
  let pendingLoss = 0
  let updateCount = 0
  let sampleCount = 0
  let totalLoss = 0
  let updatedParameterCount = 0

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
    learnerUpdates?.push(update)
    updateCount++
    sampleCount += pendingSamples
    totalLoss += pendingLoss
    updatedParameterCount += optimizerMetrics.updatedParameterCount
    if (context?.telemetry?.wants(LEARNER_UPDATE_METRIC) === true) {
      context.telemetry.record(LEARNER_UPDATE_METRIC, update)
    }
    pendingSamples = 0
    pendingLoss = 0
  }

  const trainer: Trainer = {
    train(data: TrainingData): void {
      const startedAt = performance.now()
      if (!Number.isSafeInteger(data.count) || data.count <= 0) {
        throw new Error(
          'Backprop training data count must be a positive integer'
        )
      }
      if (data.inputs.length < data.count || data.targets.length < data.count) {
        throw new Error('Backprop training data is shorter than its count')
      }
      const batchSize = Math.min(
        trainerOptions.batchSize ?? data.count,
        data.count
      )
      const firstTarget = data.targets[0]
      if (firstTarget === undefined || firstTarget.length === 0) {
        throw new Error('Backprop training data has no output targets')
      }
      const outputBuffer = new Float64Array(firstTarget.length)
      const outputGradients = new Float64Array(firstTarget.length)
      let usedFusedBatch = false
      for (let epoch = 0; epoch < epochs; epoch++) {
        for (
          let batchStart = 0;
          batchStart < data.count;
          batchStart += batchSize
        ) {
          const batchEnd = Math.min(data.count, batchStart + batchSize)
          const currentBatchSize = batchEnd - batchStart
          executor.zeroGradients()
          if (executor.accumulateBatchGradients != null) {
            usedFusedBatch = true
            pendingLoss += executor.accumulateBatchGradients(
              data.inputs,
              batchStart,
              batchEnd,
              (output, sampleIndex, gradients) => {
                const target = data.targets[sampleIndex]
                if (target == null) {
                  throw new Error(
                    `Backprop training target ${sampleIndex} is missing`
                  )
                }
                const loss = supervisedLossInto(
                  data.loss,
                  output,
                  target,
                  gradients
                )
                for (
                  let outputIndex = 0;
                  outputIndex < gradients.length;
                  outputIndex++
                ) {
                  gradients[outputIndex] =
                    (gradients[outputIndex] as number) / currentBatchSize
                }
                return loss
              }
            )
            pendingSamples += currentBatchSize
          } else {
            for (
              let sampleIndex = batchStart;
              sampleIndex < batchEnd;
              sampleIndex++
            ) {
              const input = data.inputs[sampleIndex]
              const target = data.targets[sampleIndex]
              if (input === undefined || target === undefined) {
                throw new Error(
                  `Backprop training sample ${sampleIndex} is missing`
                )
              }
              const output =
                executor.forwardInto?.(input, outputBuffer) ??
                executor.forward(input)
              const loss = supervisedLossInto(
                data.loss,
                output,
                target,
                outputGradients
              )
              for (
                let outputIndex = 0;
                outputIndex < outputGradients.length;
                outputIndex++
              ) {
                outputGradients[outputIndex] =
                  (outputGradients[outputIndex] as number) / currentBatchSize
              }
              executor.accumulateBackward(outputGradients)
              pendingSamples++
              pendingLoss += loss
            }
          }
          const metrics = optimizer.update(executor, {
            weight: currentBatchSize,
          })
          if (metrics != null) recordUpdate(metrics)
        }
      }
      const tailMetrics = optimizer.flush(executor)
      if (tailMetrics != null) recordUpdate(tailMetrics)
      if (
        inheritance === 'lamarckian' &&
        context != null &&
        (executor.hasParameterChanges?.() ?? true)
      ) {
        context.scheduleWriteback?.(executor)
      }
      const development = executor.getDevelopmentMetrics()
      const summary: BackpropLearnerSummary = {
        version: BACKPROP_LEARNER_SUMMARY_VERSION,
        learner: 'supervised-backprop',
        updates: updateCount,
        samples: sampleCount,
        totalLoss,
        meanLoss: sampleCount === 0 ? 0 : totalLoss / sampleCount,
        updatedParameterCount,
        elapsedMs: performance.now() - startedAt,
        fusedBatch: usedFusedBatch,
        retainedUpdateDetails: learnerUpdates?.length ?? 0,
        zeroGradientUpdates: development.zeroGradientUpdateCount,
        zeroDisplacementUpdates: development.zeroDisplacementUpdateCount,
      }
      context?.recordTelemetry?.(
        executor,
        BACKPROP_LEARNER_SUMMARY_TELEMETRY,
        summary
      )
      if (learnerUpdates != null) {
        context?.recordTelemetry?.(executor, 'learner-updates', [
          ...learnerUpdates,
        ])
      }
    },
  }

  return trainer
}

export default createAgent
