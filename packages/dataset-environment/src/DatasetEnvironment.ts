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

import type { Dataset } from './Dataset.js'
import { datasetToSharedBuffer } from './datasetToSharedBuffer.js'
import { crossentropy, mse } from './error.js'
import type { Matrix } from './types.js'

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

  constructor(dataset: Dataset, runtimeOptions?: EnvironmentRuntimeOptions) {
    this.dataset = dataset
    this.description = {
      inputs: dataset.dimensions.inputs,
      outputs: dataset.dimensions.outputs,
    }
    this.runtimeOptions = runtimeOptions as
      | EnvironmentRuntimeOptions<TrainerFactory, TrainerFactoryOptions>
      | undefined
  }

  evaluate(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number {
    if (this.runtimeOptions?.createAgent != null) {
      // Supervised: train on training split, score on validation split
      const options = (this.runtimeOptions.agentOptions ??
        {}) as TrainerFactoryOptions
      const trainer = this.runtimeOptions.createAgent(
        executor,
        options,
        context
      )
      trainer.train(this.getTrainingData())
      const validation = this.getValidationData()
      if (!isTrainableExecutor(executor)) {
        throw new Error(
          'A learned dataset evaluation requires a trainable executor'
        )
      }
      const onlineAdaptationScore = this.scoreData(executor, validation)
      return finalizeLearningEvaluation({
        executor,
        context,
        onlineAdaptationScore,
        finalizeAdaptation: () => {},
        scoreCandidate: (candidateExecutor) => {
          const score = this.scoreData(candidateExecutor, validation)
          return { score, result: score }
        },
      }).redevelopedFinalScore
    }
    // Direct: no training, score on training split
    return this.scoreData(executor, this.getTrainingData())
  }

  private scoreData(executor: StaticExecutor, data: TrainingData): number {
    const predictions = executor.forwardBatch(
      data.inputs as (number[] | Float64Array)[]
    )
    return this.computeFitness(data.targets, predictions)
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
    }
  }

  getValidationData(): TrainingData {
    return {
      inputs: this.dataset.validationInputs,
      targets: this.dataset.validationTargets,
      count: this.dataset.validationCount,
    }
  }

  getLossConfig(): LossConfig {
    return {
      isClassification: this.dataset.isClassification,
      oneHotOutput: this.dataset.oneHotOutput,
    }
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
    return datasetToSharedBuffer(this.dataset)
  }
}
