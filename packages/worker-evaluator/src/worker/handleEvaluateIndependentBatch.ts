import type { EvaluationOutcome } from '@neat-evolution/core'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import type { WorkerContext } from '@neat-evolution/worker-runtime'

import type {
  EvaluateIndependentBatchPayload,
  EvaluateIndependentBatchResult,
} from '../actions.js'
import { createBoundContext } from './createBoundContext.js'
import { createCachedExecutorEntry } from './createCachedExecutorEntry.js'
import type { ThreadContext } from './ThreadContext.js'

export type HandleEvaluateIndependentBatchFn = (
  options: EvaluateIndependentBatchPayload,
  context: ThreadContext & Partial<WorkerContext>
) => Promise<EvaluateIndependentBatchResult>

export const handleEvaluateIndependentBatch: HandleEvaluateIndependentBatchFn =
  async (options, context) => {
    const startedAt = performance.now()
    const memoryAtStart = process.memoryUsage()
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

    const { environment, hasLearner } = context.threadInfo
    let executorCreationMs = 0
    let evaluationMs = 0
    let finalizationMs = 0
    let maxObservedRssBytes = memoryAtStart.rss
    let maxObservedHeapUsedBytes = memoryAtStart.heapUsed
    const observeMemory = (): void => {
      const memory = process.memoryUsage()
      maxObservedRssBytes = Math.max(maxObservedRssBytes, memory.rss)
      maxObservedHeapUsedBytes = Math.max(
        maxObservedHeapUsedBytes,
        memory.heapUsed
      )
    }
    const createContext = (executor: StaticExecutor, index: number) => {
      const boundContext = createBoundContext({
        telemetry: context.telemetry,
        rng: createRNG(
          seeds == null ? `${seed ?? ''}:independent:${index}` : seeds[index]
        ),
      })
      boundContext.executorMap.set(executor, 0)
      return boundContext
    }

    let outcomes: EvaluationOutcome[]
    let maximumLiveExecutors: number
    if (hasLearner) {
      outcomes = []
      maximumLiveExecutors = genomeOptions.length === 0 ? 0 : 1
      for (let index = 0; index < genomeOptions.length; index++) {
        const factoryOptions = genomeOptions[index]
        if (factoryOptions == null) {
          throw new Error(`Missing genome factory options at index ${index}`)
        }
        const creationStartedAt = performance.now()
        const executor = createCachedExecutorEntry(factoryOptions, context, {
          cache: false,
        }).executor
        executorCreationMs += performance.now() - creationStartedAt
        observeMemory()
        const boundContext = createContext(executor, index)
        const evaluationStartedAt = performance.now()
        const fitness = environment.isAsync
          ? await environment.evaluateAsync(executor, boundContext)
          : environment.evaluate(executor, boundContext)
        evaluationMs += performance.now() - evaluationStartedAt
        observeMemory()
        const finalizationStartedAt = performance.now()
        const outcome = (await boundContext.finalize([fitness]))[0]
        finalizationMs += performance.now() - finalizationStartedAt
        if (outcome == null) {
          throw new Error(`Missing independent outcome at index ${index}`)
        }
        outcomes.push(outcome)
        observeMemory()
      }
    } else {
      const executorCreationStartedAt = performance.now()
      const executors = genomeOptions.map(
        (factoryOptions) =>
          createCachedExecutorEntry(factoryOptions, context, { cache: false })
            .executor
      )
      executorCreationMs = performance.now() - executorCreationStartedAt
      maximumLiveExecutors = executors.length
      observeMemory()
      const boundContexts = executors.map((executor, index) =>
        createContext(executor, index)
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
      evaluationMs = performance.now() - evaluationStartedAt
      observeMemory()
      const finalizationStartedAt = performance.now()
      outcomes = await Promise.all(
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
      finalizationMs = performance.now() - finalizationStartedAt
      observeMemory()
    }
    const memoryAtEnd = process.memoryUsage()
    return {
      outcomes,
      performance: {
        itemCount: genomeOptions.length,
        maximumLiveExecutors,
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
