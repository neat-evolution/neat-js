import { createBoundContext } from '@neat-evolution/evaluator'
import { createRNG } from '@neat-evolution/utils'
import type { WorkerContext } from '@neat-evolution/worker-runtime'

import type {
  EvaluateIndependentBatchPayload,
  EvaluateIndependentBatchResult,
} from '../actions.js'
import { createWorkerExecutor } from './createWorkerExecutor.js'
import { readMemoryUsage } from './readMemoryUsage.js'
import type { ThreadContext } from './ThreadContext.js'

export type HandleEvaluateIndependentBatchFn = (
  options: EvaluateIndependentBatchPayload,
  context: ThreadContext & Partial<WorkerContext>
) => Promise<EvaluateIndependentBatchResult>

export const handleEvaluateIndependentBatch: HandleEvaluateIndependentBatchFn =
  async (options, context) => {
    const startedAt = performance.now()
    const memoryAtStart = readMemoryUsage()
    const { genomeOptions, seed, seeds } = options
    if (context.threadInfo == null) {
      throw new Error(
        'handleEvaluateIndependentBatch threadInfo not initialized'
      )
    }
    if (context.genomeFactoryConfig == null) {
      throw new Error('genomeFactoryConfig not initialized')
    }
    if (seed != null && seeds != null) {
      throw new Error(
        'Independent batch accepts either seed or seeds, not both'
      )
    }
    if (seeds != null && seeds.length !== genomeOptions.length) {
      throw new Error(
        `Expected ${genomeOptions.length} independent seeds, received ${seeds.length}`
      )
    }

    const { environment } = context.threadInfo
    let maxObservedRssBytes = memoryAtStart.rss
    let maxObservedHeapUsedBytes = memoryAtStart.heapUsed
    const observeMemory = (): void => {
      const memory = readMemoryUsage()
      maxObservedRssBytes = Math.max(maxObservedRssBytes, memory.rss)
      maxObservedHeapUsedBytes = Math.max(
        maxObservedHeapUsedBytes,
        memory.heapUsed
      )
    }
    const executorCreationStartedAt = performance.now()
    const executors = genomeOptions.map((factoryOptions) =>
      createWorkerExecutor(factoryOptions, context)
    )
    const executorCreationMs = performance.now() - executorCreationStartedAt
    observeMemory()
    const boundContexts = executors.map((executor, index) =>
      createBoundContext(
        {
          telemetry: context.telemetry,
          rng: createRNG(
            seeds == null ? `${seed ?? ''}:independent:${index}` : seeds[index]
          ),
        },
        [executor]
      )
    )
    const evaluationStartedAt = performance.now()
    const fitnessScores = environment.isAsync
      ? environment.evaluateBatchAsync != null
        ? await environment.evaluateBatchAsync(executors, boundContexts)
        : await Promise.all(
            executors.map((executor, index) =>
              environment.evaluateAsync(executor, boundContexts[index])
            )
          )
      : environment.evaluateBatch != null
        ? environment.evaluateBatch(executors, boundContexts)
        : executors.map((executor, index) =>
            environment.evaluate(executor, boundContexts[index])
          )
    if (fitnessScores.length !== executors.length) {
      throw new Error(
        `Expected ${executors.length} independent fitness scores, received ${fitnessScores.length}`
      )
    }
    const evaluationMs = performance.now() - evaluationStartedAt
    observeMemory()
    const finalizationStartedAt = performance.now()
    const outcomes = await Promise.all(
      boundContexts.map(async (boundContext, index) => {
        const fitness = fitnessScores[index]
        if (fitness === undefined) {
          throw new Error(`Missing independent fitness at index ${index}`)
        }
        const outcome = (await boundContext.finalize([fitness]))[0]
        if (outcome == null) {
          throw new Error(`Missing independent outcome at index ${index}`)
        }
        return outcome
      })
    )
    const finalizationMs = performance.now() - finalizationStartedAt
    observeMemory()
    const memoryAtEnd = readMemoryUsage()
    return {
      outcomes,
      performance: {
        itemCount: genomeOptions.length,
        maximumLiveExecutors: executors.length,
        executorCreationMs,
        evaluationMs,
        finalizationMs,
        elapsedMs: performance.now() - startedAt,
        rssStartBytes: memoryAtStart.rss,
        rssEndBytes: memoryAtEnd.rss,
        maxObservedRssBytes: Math.max(maxObservedRssBytes, memoryAtEnd.rss),
        heapUsedStartBytes: memoryAtStart.heapUsed,
        heapUsedEndBytes: memoryAtEnd.heapUsed,
        maxObservedHeapUsedBytes: Math.max(
          maxObservedHeapUsedBytes,
          memoryAtEnd.heapUsed
        ),
      },
    }
  }
