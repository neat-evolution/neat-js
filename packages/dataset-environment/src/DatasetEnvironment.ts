import type {
  Environment,
  EnvironmentDescription,
  SupervisedEnvironment,
} from '@neat-evolution/environment'
import {
  type EnvironmentRuntimeOptions,
  finalizeLearningEvaluation,
  type LossConfig,
  type PartialEvaluationContext,
  type TrainerFactory,
  type TrainerFactoryOptions,
  type TrainingData,
} from '@neat-evolution/evaluation-runtime'
import {
  isTrainableExecutor,
  type StaticExecutor,
} from '@neat-evolution/executor'
import { oneHotAccuracy } from './accuracy.js'
import type { Dataset } from './Dataset.js'
import { datasetToSharedBuffer } from './datasetToSharedBuffer.js'
import { crossentropy, mse } from './error.js'
import type { Matrix } from './types.js'

export type DatasetSelectionSplit = 'training' | 'validation'

export interface DatasetEnvironmentOptions {
  /** Split used for canonical evolutionary fitness. Defaults to training. */
  selectionSplit?: DatasetSelectionSplit
}

export class DatasetEnvironment
  implements
    Environment<SharedArrayBuffer>,
    SupervisedEnvironment<SharedArrayBuffer>
{
  public readonly dataset: Dataset
  public readonly description: EnvironmentDescription
  public readonly isAsync = false
  private readonly runtimeOptions:
    | EnvironmentRuntimeOptions<TrainerFactory, TrainerFactoryOptions>
    | undefined
  private readonly options: DatasetEnvironmentOptions

  constructor(
    dataset: Dataset,
    runtimeOptions?: EnvironmentRuntimeOptions,
    options: DatasetEnvironmentOptions = {}
  ) {
    this.dataset = dataset
    this.description = {
      inputs: dataset.dimensions.inputs,
      outputs: dataset.dimensions.outputs,
    }
    this.runtimeOptions = runtimeOptions as
      | EnvironmentRuntimeOptions<TrainerFactory, TrainerFactoryOptions>
      | undefined
    this.options = validateEnvironmentOptions(options)
  }

  evaluate(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number {
    if (this.runtimeOptions?.createAgent != null) {
      // Supervised: train on training split, then score the declared selection split.
      const options = (this.runtimeOptions.agentOptions ??
        {}) as TrainerFactoryOptions
      const trainer = this.runtimeOptions.createAgent(
        executor,
        options,
        context
      )
      trainer.train(this.getTrainingData())
      const selection = this.getSelectionData()
      if (!isTrainableExecutor(executor)) {
        throw new Error(
          'A learned dataset evaluation requires a trainable executor'
        )
      }
      const online = this.scoreData(executor, selection)
      const finalized = finalizeLearningEvaluation({
        executor,
        context,
        onlineAdaptationScore: online.fitness,
        finalizeAdaptation: () => {},
        scoreCandidate: (candidateExecutor) => {
          const result = this.scoreData(candidateExecutor, selection)
          return { score: result.fitness, result }
        },
      })
      context?.recordTelemetry?.(
        executor,
        'dataset-selection',
        finalized.result
      )
      return finalized.redevelopedFinalScore
    }
    const result = this.scoreData(executor, this.getSelectionData())
    context?.recordTelemetry?.(executor, 'dataset-selection', result)
    return result.fitness
  }

  private scoreData(
    executor: StaticExecutor,
    data: TrainingData
  ): { fitness: number; accuracy: number | null } {
    const predictions = executor.forwardBatch(
      data.inputs as (number[] | Float64Array)[]
    )
    return {
      fitness: this.computeFitness(data.targets, predictions),
      accuracy:
        this.dataset.isClassification && this.dataset.oneHotOutput
          ? oneHotAccuracy(data.targets as Matrix, predictions as Matrix)
          : null,
    }
  }

  async evaluateAsync(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): Promise<number> {
    return this.evaluate(executor, context)
  }

  evaluateBatch(
    executors: StaticExecutor[],
    contexts?: readonly PartialEvaluationContext[]
  ): number[] {
    return executors.map((executor, index) =>
      this.evaluate(executor, contexts?.[index])
    )
  }

  async evaluateBatchAsync(
    executors: StaticExecutor[],
    contexts?: readonly PartialEvaluationContext[]
  ): Promise<number[]> {
    const promises = executors.map(
      async (executor, index) =>
        await this.evaluateAsync(executor, contexts?.[index])
    )
    return await Promise.all(promises)
  }

  getTrainingData(): TrainingData {
    return {
      inputs: this.dataset.trainingInputs,
      targets: this.dataset.trainingTargets,
      count: this.dataset.trainingCount,
      loss: this.getLossConfig(),
    }
  }

  getValidationData(): TrainingData {
    return {
      inputs: this.dataset.validationInputs,
      targets: this.dataset.validationTargets,
      count: this.dataset.validationCount,
      loss: this.getLossConfig(),
    }
  }

  getLossConfig(): LossConfig {
    return this.dataset.isClassification && this.dataset.oneHotOutput
      ? { kind: 'categorical-cross-entropy' }
      : { kind: 'mean-squared-error' }
  }

  computeFitness(
    targets: ReadonlyArray<number[] | Float64Array>,
    predictions: ReadonlyArray<number[] | Float64Array>
  ): number {
    const norm = this.dataset.isClassification && this.dataset.oneHotOutput
    if (norm) {
      return Math.exp(
        -crossentropy(targets as Matrix, predictions as Matrix, norm)
      )
    }
    const e = 1.0 - mse(targets as Matrix, predictions as Matrix, norm)
    return Number.isFinite(e) ? e : 0.0
  }

  toFactoryOptions(): SharedArrayBuffer {
    const buffer = datasetToSharedBuffer(this.dataset)
    const metadata = new Int32Array(buffer, 0, 9)
    metadata[8] = this.options.selectionSplit === 'validation' ? 1 : 0
    return buffer
  }

  private getSelectionData(): TrainingData {
    const rawOptions = this.runtimeOptions?.agentOptions
    const learnerSelectionSplit =
      typeof rawOptions === 'object' &&
      rawOptions !== null &&
      'selectionSplit' in rawOptions
        ? rawOptions.selectionSplit
        : undefined
    const selectionSplit = learnerSelectionSplit ?? this.options.selectionSplit
    if (selectionSplit === 'validation') {
      if (this.dataset.validationCount === 0) {
        throw new Error('Dataset validation selection requires validation data')
      }
      return this.getValidationData()
    }
    if (selectionSplit == null || selectionSplit === 'training') {
      return this.getTrainingData()
    }
    throw new Error(
      'Dataset learner selectionSplit must be "training" or "validation"'
    )
  }
}

function validateEnvironmentOptions(
  options: DatasetEnvironmentOptions
): DatasetEnvironmentOptions {
  if (
    options.selectionSplit != null &&
    options.selectionSplit !== 'training' &&
    options.selectionSplit !== 'validation'
  ) {
    throw new Error(
      'Dataset environment selectionSplit must be "training" or "validation"'
    )
  }
  return { ...options }
}
