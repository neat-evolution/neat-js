import type {
  Environment,
  EnvironmentDescription,
} from '@neat-evolution/environment'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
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

interface DatasetSplit {
  inputs: Matrix
  targets: Matrix
}

export class DatasetEnvironment implements Environment<SharedArrayBuffer> {
  public readonly dataset: Dataset
  public readonly description: EnvironmentDescription
  public readonly isAsync = false
  private readonly options: DatasetEnvironmentOptions

  constructor(dataset: Dataset, options: DatasetEnvironmentOptions = {}) {
    this.dataset = dataset
    this.description = {
      inputs: dataset.dimensions.inputs,
      outputs: dataset.dimensions.outputs,
    }
    this.options = validateEnvironmentOptions(options)
  }

  evaluate(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number {
    const result = this.scoreData(executor, this.getSelectionData())
    context?.recordTelemetry?.(executor, 'dataset-selection', result)
    return result.fitness
  }

  private scoreData(
    executor: StaticExecutor,
    data: DatasetSplit
  ): { fitness: number; accuracy: number | null } {
    const predictions = executor.forwardBatch(data.inputs)
    return {
      fitness: this.computeFitness(data.targets, predictions),
      accuracy:
        this.dataset.isClassification && this.dataset.oneHotOutput
          ? oneHotAccuracy(data.targets, predictions as Matrix)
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

  private getSelectionData(): DatasetSplit {
    if (this.options.selectionSplit === 'validation') {
      if (this.dataset.validationCount === 0) {
        throw new Error('Dataset validation selection requires validation data')
      }
      return {
        inputs: this.dataset.validationInputs,
        targets: this.dataset.validationTargets,
      }
    }
    return {
      inputs: this.dataset.trainingInputs,
      targets: this.dataset.trainingTargets,
    }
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
