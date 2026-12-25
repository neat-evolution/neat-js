import type { StaticExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vite-plus/test'
import { handleEvaluateIndependentBatch } from '../src/worker/handleEvaluateIndependentBatch.js'

describe('handleEvaluateIndependentBatch', () => {
  test('evaluates a page with one vectorized call', async () => {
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
