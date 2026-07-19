import type { StaticExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'
import { handleEvaluateIndependentBatch } from '../src/worker/handleEvaluateIndependentBatch.js'

describe('handleEvaluateIndependentBatch', () => {
  test('creates, evaluates, and finalizes learned page members one at a time', async () => {
    let created = 0
    const createdAtEvaluation: number[] = []
    const createExecutor = (): StaticExecutor => {
      created++
      return {
        forward: () => new Float64Array([0]),
        forwardBatch: () => [],
      }
    }
    const result = await handleEvaluateIndependentBatch(
      {
        genomeOptions: [
          { hiddenNodes: [], links: [] },
          { hiddenNodes: [], links: [] },
          { hiddenNodes: [], links: [] },
        ],
        seeds: ['a', 'b', 'c'],
      },
      {
        executorCache: undefined,
        genomeFactoryConfig: {
          configProvider: {} as never,
          stateProvider: {} as never,
          genomeOptions: {},
          initConfig: { inputs: 1, outputs: 1 },
        },
        threadInfo: {
          createConfig: (() => ({})) as never,
          createState: (() => ({})) as never,
          createGenome: (() => ({})) as never,
          createPhenotype: (() => ({})) as never,
          createExecutor,
          hasLearner: true,
          environment: {
            description: { inputs: 1, outputs: 1 },
            isAsync: false,
            evaluate: () => {
              createdAtEvaluation.push(created)
              return 1
            },
            evaluateAsync: async () => 1,
            toFactoryOptions: () => null,
          },
        },
      }
    )

    expect(createdAtEvaluation).toEqual([1, 2, 3])
    expect(result.outcomes).toHaveLength(3)
    expect(result.performance).toMatchObject({
      itemCount: 3,
      maximumLiveExecutors: 1,
    })
  })

  test('retains vectorized page evaluation for vanilla environments', async () => {
    let created = 0
    let createdAtBatchEvaluation = 0
    const createExecutor = (): StaticExecutor => {
      created++
      return {
        forward: () => new Float64Array([0]),
        forwardBatch: () => [],
      }
    }
    const result = await handleEvaluateIndependentBatch(
      {
        genomeOptions: [
          { hiddenNodes: [], links: [] },
          { hiddenNodes: [], links: [] },
          { hiddenNodes: [], links: [] },
        ],
      },
      {
        executorCache: undefined,
        genomeFactoryConfig: {
          configProvider: {} as never,
          stateProvider: {} as never,
          genomeOptions: {},
          initConfig: { inputs: 1, outputs: 1 },
        },
        threadInfo: {
          createConfig: (() => ({})) as never,
          createState: (() => ({})) as never,
          createGenome: (() => ({})) as never,
          createPhenotype: (() => ({})) as never,
          createExecutor,
          hasLearner: false,
          environment: {
            description: { inputs: 1, outputs: 1 },
            isAsync: false,
            evaluate: () => 1,
            evaluateAsync: async () => 1,
            evaluateBatch: (executors) => {
              createdAtBatchEvaluation = created
              return executors.map(() => 1)
            },
            toFactoryOptions: () => null,
          },
        },
      }
    )

    expect(createdAtBatchEvaluation).toBe(3)
    expect(result.performance.maximumLiveExecutors).toBe(3)
  })
})
