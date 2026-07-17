// @vitest-environment jsdom
import type { GenomeFactoryOptions } from '@neat-evolution/core'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { handleEvaluateGroup } from '../../src/worker/handleEvaluateGroup.js'
import { handleEvaluateIndependentBatch } from '../../src/worker/handleEvaluateIndependentBatch.js'
import type { ThreadContext } from '../../src/worker/ThreadContext.js'

const stubConfigProvider = {} as unknown as NonNullable<
  ThreadContext['genomeFactoryConfig']
>['configProvider']
const stubStateProvider = {} as unknown as NonNullable<
  ThreadContext['genomeFactoryConfig']
>['stateProvider']
const stubGenomeOptions = {} as unknown as NonNullable<
  ThreadContext['genomeFactoryConfig']
>['genomeOptions']
const stubInitConfig = {} as unknown as NonNullable<
  ThreadContext['genomeFactoryConfig']
>['initConfig']
const stubGenomeFactoryOptions = {
  genomeData: { nodes: [], links: [] },
} as unknown as GenomeFactoryOptions

function createExecutor(id: number): TrainableExecutor {
  return {
    forward: () => new Float64Array(0),
    forwardBatch: () => [],
    backward() {},
    accumulateBackward() {},
    applyGradients() {},
    zeroGradients() {},
    getWeightGradients: () => new Float64Array(0),
    createSnapshot() {
      return this
    },
    getUpdatedActions() {
      return { actions: [], nodeBiasDeltas: [[id, id + 0.5]] }
    },
  }
}

function createThreadContext(environment: object): ThreadContext {
  let executorIndex = 0
  return {
    genomeFactoryConfig: {
      configProvider: stubConfigProvider,
      stateProvider: stubStateProvider,
      genomeOptions: stubGenomeOptions,
      initConfig: stubInitConfig,
    },
    executorCache: new Map() as never,
    threadInfo: {
      createGenome: vi.fn().mockReturnValue({}),
      createPhenotype: vi.fn().mockReturnValue({}),
      createExecutor: vi.fn(() => createExecutor(executorIndex++)),
      environment,
    } as unknown as NonNullable<ThreadContext['threadInfo']>,
  }
}

describe('worker evaluation protocol', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  test('semantic group invokes the environment once and correlates enrichment', async () => {
    const events: string[] = []
    const distinctExecutors = new Set<TrainableExecutor>()
    const environment = {
      isAsync: false,
      evaluateGroup: vi.fn(
        (executors: TrainableExecutor[], context: Record<string, unknown>) => {
          executors.forEach((executor) => {
            distinctExecutors.add(executor)
          })
          const runtime = context as {
            scheduleWriteback(executor: TrainableExecutor): void
            scheduleEvaluationFinalizer(
              executor: TrainableExecutor,
              callback: () => void
            ): void
            onFitness(
              executor: TrainableExecutor,
              callback: (fitness: number) => void
            ): void
            recordTelemetry(
              executor: TrainableExecutor,
              metric: string,
              value: unknown
            ): void
          }
          executors.forEach((executor, index) => {
            runtime.scheduleWriteback(executor)
            runtime.scheduleEvaluationFinalizer(executor, () => {
              events.push(`finalize:${index}`)
            })
            runtime.onFitness(executor, (fitness) => {
              events.push(`fitness:${index}:${fitness}`)
            })
            runtime.recordTelemetry(executor, 'participant', index)
          })
          return [5, 9]
        }
      ),
    }
    const context = createThreadContext(environment)

    const result = await handleEvaluateGroup(
      {
        genomeOptions: [stubGenomeFactoryOptions, stubGenomeFactoryOptions],
      },
      context
    )

    expect(environment.evaluateGroup).toHaveBeenCalledTimes(1)
    expect(distinctExecutors.size).toBe(2)
    expect(result.outcomes).toEqual([
      {
        fitness: 5,
        writeback: { actions: [], nodeBiasDeltas: [[0, 0.5]] },
        telemetry: { participant: 0 },
      },
      {
        fitness: 9,
        writeback: { actions: [], nodeBiasDeltas: [[1, 1.5]] },
        telemetry: { participant: 1 },
      },
    ])
    expect(events).toEqual([
      'finalize:0',
      'finalize:1',
      'fitness:0:5',
      'fitness:1:9',
    ])
  })

  test('independent batch gives every participant an isolated context', async () => {
    const contexts = new Set<object>()
    const environment = {
      isAsync: false,
      evaluate: vi.fn(
        (executor: TrainableExecutor, context: Record<string, unknown>) => {
          contexts.add(context)
          const runtime = context as {
            scheduleWriteback(executor: TrainableExecutor): void
          }
          runtime.scheduleWriteback(executor)
          return contexts.size
        }
      ),
    }
    const context = createThreadContext(environment)

    const result = await handleEvaluateIndependentBatch(
      {
        genomeOptions: [stubGenomeFactoryOptions, stubGenomeFactoryOptions],
      },
      context
    )

    expect(contexts.size).toBe(2)
    expect(result.outcomes.map(({ fitness }) => fitness)).toEqual([1, 2])
    expect(result.outcomes.map(({ writeback }) => writeback)).toEqual([
      { actions: [], nodeBiasDeltas: [[0, 0.5]] },
      { actions: [], nodeBiasDeltas: [[1, 1.5]] },
    ])
  })
})
