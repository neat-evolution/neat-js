import { createGenomeUpdate, genomeUpdateIdentity } from '@neat-evolution/core'
import type {
  StaticExecutor,
  TrainableExecutor,
} from '@neat-evolution/executor'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Dataset, DatasetOptions } from '../src/index.js'
import {
  DatasetEnvironment,
  datasetFromSharedBuffer,
  defaultDatasetOptions,
  loadDataset,
} from '../src/index.js'

describe('DatasetEnvironment', () => {
  test('scores the redeveloped learned candidate as canonical fitness', () => {
    const redevelop = vi.fn()
    const update = createGenomeUpdate({
      algorithm: 'dataset-test',
      sourceRevision: 0,
      structuralSignature: 'fixed',
      parameters: [],
    })
    const executor: TrainableExecutor = {
      forward: () => new Float64Array([0.2, 0.8]),
      forwardBatch: (batch) => batch.map(() => new Float64Array([0.2, 0.8])),
      backward() {},
      accumulateBackward() {},
      applyGradients() {},
      zeroGradients() {},
      getWeightGradients: () => new Float64Array(0),
      getParameterActions: () => [],
      getOwnedParameters: () => [],
      getOwnedGradients: () => [],
      applyOwnedGradients() {},
      createSnapshot() {
        return this
      },
      createRedevelopedCandidate() {
        redevelop()
        return {
          id: genomeUpdateIdentity(update),
          executor: {
            forward: () => new Float64Array([0.9, 0.1]),
            forwardBatch: (batch) =>
              batch.map(() => new Float64Array([0.9, 0.1])),
          },
          update,
        }
      },
      getDevelopmentMetrics: () => ({
        numericRefreshCount: 0,
        fullRedevelopmentCount: 1,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      }),
    }
    const dataset: Dataset = {
      dimensions: { inputs: 1, outputs: 2 },
      isClassification: true,
      oneHotOutput: true,
      trainingInputs: [[0]],
      trainingTargets: [[1, 0]],
      validationInputs: [[1]],
      validationTargets: [[0, 1]],
      testInputs: [],
      testTargets: [],
      totalCount: 2,
      trainingCount: 1,
      validationCount: 1,
      testCount: 0,
    }
    const train = vi.fn()
    const environment = new DatasetEnvironment(dataset, {
      createAgent: () => ({ train }),
      agentOptions: { selectionSplit: 'training' },
    })

    expect(environment.evaluate(executor)).toBeCloseTo(0.9, 12)
    expect(train).toHaveBeenCalledOnce()
    expect(redevelop).toHaveBeenCalledOnce()
  })

  test('should create a DatasetEnvironment', async () => {
    const options = {
      ...defaultDatasetOptions,
      validationFraction: 0.1,
      testFraction: 0.1,
      dataset: new URL('./fixtures/iris-truncated', import.meta.url).pathname,
    }
    const dataset = await loadDataset(options)
    const environment = new DatasetEnvironment(dataset)
    expect(environment).toBeDefined()
  })

  describe('DatasetEnvironment.toSharedBuffer', () => {
    let options: DatasetOptions
    let dataset: Dataset
    let environment: DatasetEnvironment
    beforeEach(async () => {
      options = {
        ...defaultDatasetOptions,
        validationFraction: 0.1,
        testFraction: 0.1,
        dataset: new URL('./fixtures/iris-truncated', import.meta.url).pathname,
      }
      dataset = await loadDataset(options)
      environment = new DatasetEnvironment(dataset)
    })

    test('should serialize the dataset and evaluation options', () => {
      const buffer = environment.toFactoryOptions()
      const restoredDataset = datasetFromSharedBuffer(buffer)
      expect(restoredDataset).toEqual(dataset)
      expect(new Int32Array(buffer, 0, 9)[8]).toBe(0)
    })
  })

  test('uses one declared validation selection split for vanilla evaluation', () => {
    const dataset: Dataset = {
      dimensions: { inputs: 1, outputs: 2 },
      isClassification: true,
      oneHotOutput: true,
      trainingInputs: [[0]],
      trainingTargets: [[1, 0]],
      validationInputs: [[1]],
      validationTargets: [[0, 1]],
      testInputs: [],
      testTargets: [],
      totalCount: 2,
      trainingCount: 1,
      validationCount: 1,
      testCount: 0,
    }
    const environment = new DatasetEnvironment(dataset, undefined, {
      selectionSplit: 'validation',
    })
    const executor = {
      forward: () => new Float64Array([0.1, 0.9]),
      forwardBatch: (inputs: ReadonlyArray<number[] | Float64Array>) =>
        inputs.map(() => new Float64Array([0.1, 0.9])),
    }

    expect(environment.evaluate(executor)).toBeCloseTo(0.9, 12)
    expect(new Int32Array(environment.toFactoryOptions(), 0, 9)[8]).toBe(1)
  })

  describe('batch evaluation', () => {
    let environment: DatasetEnvironment
    let executors: StaticExecutor[]
    let asyncExecutors: StaticExecutor[]

    beforeEach(async () => {
      const mockDataset: Dataset = {
        dimensions: { inputs: 1, outputs: 3 },
        isClassification: true,
        oneHotOutput: true,
        trainingInputs: [[1]],
        trainingTargets: [[0, 1, 0]], // Target for perfect prediction
        validationInputs: [],
        validationTargets: [],
        testInputs: [],
        testTargets: [],
        totalCount: 1,
        trainingCount: 1,
        validationCount: 0,
        testCount: 0,
      }
      environment = new DatasetEnvironment(mockDataset)

      const numTrainingInputs = environment.dataset.trainingInputs.length
      const perfectPrediction = [0.01, 0.98, 0.01] // Close to target [0, 1, 0]
      const predictions = Array(numTrainingInputs)
        .fill(null)
        .map(() => [...perfectPrediction])

      executors = [
        { forwardBatch: vi.fn().mockImplementation(() => predictions) },
        { forwardBatch: vi.fn().mockImplementation(() => predictions) },
      ] as unknown as StaticExecutor[]

      asyncExecutors = [
        {
          forwardBatch: vi.fn().mockImplementation(() => predictions),
        },
        {
          forwardBatch: vi.fn().mockImplementation(() => predictions),
        },
      ] as unknown as StaticExecutor[]
    })

    test('evaluateBatch should return fitness for multiple executors', () => {
      const fitnessScores = environment.evaluateBatch(executors)
      expect(fitnessScores).toHaveLength(2)
      expect(fitnessScores[0]).toBeCloseTo(0.98, 2)
      expect(fitnessScores[1]).toBeCloseTo(0.98, 2)
    })

    test('evaluateBatchAsync should return fitness for multiple async executors', async () => {
      const fitnessScores = await environment.evaluateBatchAsync(asyncExecutors)
      expect(fitnessScores).toHaveLength(2)
      expect(fitnessScores[0]).toBeCloseTo(0.98, 2)
      expect(fitnessScores[1]).toBeCloseTo(0.98, 2)
    })
  })
})
