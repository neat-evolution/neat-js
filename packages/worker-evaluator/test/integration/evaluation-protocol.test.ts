// @vitest-environment jsdom
import {
  createGenomeUpdate,
  type GenomeFactoryOptions,
  genomeUpdateIdentity,
} from '@neat-evolution/core'
import type { TrainableExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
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

const createWriteback = (id: number) =>
  createGenomeUpdate({
    algorithm: 'test',
    sourceRevision: 0,
    structuralSignature: `test:${id}`,
    parameters: [
      {
        ownerId: { kind: 'ephemeral-model', id: String(id) },
        parameterId: { kind: 'owner-scalar', name: 'bias' },
        value: id + 0.5,
      },
    ],
  })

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
    createRedevelopedCandidate() {
      const update = createWriteback(id)
      return {
        id: genomeUpdateIdentity(update),
        executor: this,
        update,
      }
    },
    getDevelopmentMetrics: () => ({
      numericRefreshCount: 2,
      fullRedevelopmentCount: 1,
      zeroGradientUpdateCount: 0,
      zeroDisplacementUpdateCount: 0,
    }),
    getParameterActions: () => [],
    getOwnedParameters: () => [],
    getGenomeUpdate: () => createWriteback(id),
    getOwnedGradients: () => [],
    applyOwnedGradients: () => {},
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
        writeback: createWriteback(0),
        telemetry: { participant: 0 },
      },
      {
        fitness: 9,
        writeback: createWriteback(1),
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
    const seeds = ['first-independent', 'second-independent']
    const environment = {
      isAsync: false,
      evaluate: vi.fn(
        (executor: TrainableExecutor, context: Record<string, unknown>) => {
          contexts.add(context)
          const runtime = context as {
            scheduleWriteback(executor: TrainableExecutor): void
            rng: { gen(): number }
          }
          runtime.scheduleWriteback(executor)
          return runtime.rng.gen()
        }
      ),
    }
    const context = createThreadContext(environment)

    const result = await handleEvaluateIndependentBatch(
      {
        genomeOptions: [stubGenomeFactoryOptions, stubGenomeFactoryOptions],
        seeds,
      },
      context
    )

    expect(contexts.size).toBe(2)
    expect(result.outcomes.map(({ fitness }) => fitness)).toEqual(
      seeds.map((seed) => createRNG(seed).gen())
    )
    expect(result.outcomes.map(({ writeback }) => writeback)).toEqual([
      createWriteback(0),
      createWriteback(1),
    ])
  })

  test('independent batch rejects an ambiguous or misaligned seed vector', async () => {
    const context = createThreadContext({
      isAsync: false,
      evaluate: vi.fn(() => 1),
    })

    await expect(
      handleEvaluateIndependentBatch(
        {
          genomeOptions: [stubGenomeFactoryOptions],
          seed: 'legacy',
          seeds: ['explicit'],
        },
        context
      )
    ).rejects.toThrow('either seed or seeds')
    await expect(
      handleEvaluateIndependentBatch(
        {
          genomeOptions: [stubGenomeFactoryOptions],
          seeds: [],
        },
        context
      )
    ).rejects.toThrow('Expected 1 independent seeds, received 0')
  })

  test('returns a structured-cloneable candidate-bound final score', async () => {
    const environment = {
      isAsync: false,
      evaluate: (
        executor: TrainableExecutor,
        context: {
          scheduleWriteback(executor: TrainableExecutor): void
          createRedevelopedCandidate(executor: TrainableExecutor): {
            id: string
          }
          recordLearningPhaseScores(
            executor: TrainableExecutor,
            scores: {
              onlineAdaptationScore: number
              redevelopedFinalScore: number
            }
          ): void
        }
      ) => {
        context.scheduleWriteback(executor)
        context.createRedevelopedCandidate(executor)
        context.recordLearningPhaseScores(executor, {
          onlineAdaptationScore: 3,
          redevelopedFinalScore: 7,
        })
        return 7
      },
    }
    const context = createThreadContext(environment)

    const result = await handleEvaluateIndependentBatch(
      { genomeOptions: [stubGenomeFactoryOptions] },
      context
    )
    const cloned = structuredClone(result)
    const outcome = cloned.outcomes[0]
    expect(outcome?.fitness).toBe(7)
    expect(outcome?.learning).toMatchObject({
      onlineAdaptationScore: 3,
      redevelopedFinalScore: 7,
      candidateId: genomeUpdateIdentity(createWriteback(0)),
    })
    expect(outcome?.writeback).toEqual(createWriteback(0))
    expect(outcome?.telemetry).toEqual({
      'development-epoch': {
        numericRefreshCount: 2,
        fullRedevelopmentCount: 1,
        zeroGradientUpdateCount: 0,
        zeroDisplacementUpdateCount: 0,
      },
      'learning-phases': {
        onlineAdaptationScore: 3,
        redevelopedFinalScore: 7,
        candidateId: genomeUpdateIdentity(createWriteback(0)),
      },
    })
  })
})
