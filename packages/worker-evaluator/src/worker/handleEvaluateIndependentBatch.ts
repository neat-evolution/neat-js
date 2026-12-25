import { scoreIndependentBatch } from '@neat-evolution/evaluator'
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
    const evaluationStartedAt = performance.now()
    const outcomes = await scoreIndependentBatch(
      environment,
      executors,
      context.telemetry,
      seeds ?? seed
    )
    const evaluationMs = performance.now() - evaluationStartedAt
    observeMemory()
    const memoryAtEnd = readMemoryUsage()
    return {
      outcomes,
      performance: {
        itemCount: genomeOptions.length,
        maximumLiveExecutors: executors.length,
        executorCreationMs,
        evaluationMs,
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
