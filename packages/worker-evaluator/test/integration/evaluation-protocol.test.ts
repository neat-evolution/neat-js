// @vitest-environment jsdom
import type { GenomeFactoryOptions } from '@neat-evolution/core'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { afterEach, describe, expect, test, vi } from 'vite-plus/test'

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

function createExecutor(): StaticExecutor {
  return {
    forward: () => new Float64Array(0),
    forwardBatch: () => [],
  }
}

function createThreadContext(environment: object): ThreadContext {
  return {
    genomeFactoryConfig: {
      configProvider: stubConfigProvider,
      stateProvider: stubStateProvider,
      genomeOptions: stubGenomeOptions,
      initConfig: stubInitConfig,
    },
    threadInfo: {
      createGenome: vi.fn().mockReturnValue({}),
      createPhenotype: vi.fn().mockReturnValue({}),
      createExecutor: vi.fn(createExecutor),
      environment,
    } as unknown as NonNullable<ThreadContext['threadInfo']>,
  }
}

describe('worker evaluation protocol', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  test('semantic group invokes the environment once and correlates telemetry', async () => {
    const distinctExecutors = new Set<StaticExecutor>()
    const environment = {
      isAsync: false,
      evaluateGroup: vi.fn(
        (executors: StaticExecutor[], context: PartialEvaluationContext) => {
          executors.forEach((executor, index) => {
            distinctExecutors.add(executor)
            context.recordTelemetry?.(executor, 'participant', index)
          })
          return [5, 9]
        }
      ),
    }

    const result = await handleEvaluateGroup(
      {
        genomeOptions: [stubGenomeFactoryOptions, stubGenomeFactoryOptions],
      },
      createThreadContext(environment)
    )

    expect(environment.evaluateGroup).toHaveBeenCalledTimes(1)
    expect(distinctExecutors.size).toBe(2)
    expect(structuredClone(result).outcomes).toEqual([
      { fitness: 5, telemetry: { participant: 0 } },
      { fitness: 9, telemetry: { participant: 1 } },
    ])
  })

  test('independent batch gives every participant an isolated context', async () => {
    const contexts = new Set<object>()
    const seeds = ['first-independent', 'second-independent']
    const environment = {
      isAsync: false,
      evaluate: vi.fn(
        (_executor: StaticExecutor, context: PartialEvaluationContext) => {
          contexts.add(context)
          return context.rng.gen()
        }
      ),
    }

    const result = await handleEvaluateIndependentBatch(
      {
        genomeOptions: [stubGenomeFactoryOptions, stubGenomeFactoryOptions],
        seeds,
      },
      createThreadContext(environment)
    )

    expect(contexts.size).toBe(2)
    expect(result.outcomes.map(({ fitness }) => fitness)).toEqual(
      seeds.map((seed) => createRNG(seed).gen())
    )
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
})
