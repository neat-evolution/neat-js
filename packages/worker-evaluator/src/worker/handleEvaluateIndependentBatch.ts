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
    const executors = genomeOptions.map(
      (factoryOptions) =>
        createCachedExecutorEntry(factoryOptions, context, { cache: false })
          .executor
    )
    const boundContexts = executors.map((executor, index) => {
      const boundContext = createBoundContext({
        send: context.send,
        call: context.call,
        stats: context.stats,
        rng: createRNG(
          seeds == null ? `${seed ?? ''}:independent:${index}` : seeds[index]
        ),
      })
      boundContext.executorMap.set(executor, 0)
      return boundContext
    })

    let fitnessScores: number[]
    if (environment.isAsync) {
      fitnessScores =
        environment.evaluateBatchAsync != null
          ? await environment.evaluateBatchAsync(executors, boundContexts)
          : await Promise.all(
              executors.map((executor, index) =>
                environment.evaluateAsync(executor, boundContexts[index])
              )
            )
    } else {
      fitnessScores =
        environment.evaluateBatch != null
          ? environment.evaluateBatch(executors, boundContexts)
          : executors.map((executor, index) =>
              environment.evaluate(executor, boundContexts[index])
            )
    }
    if (fitnessScores.length !== executors.length) {
      throw new Error(
        `Expected ${executors.length} independent fitness scores, received ${fitnessScores.length}`
      )
    }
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
    return { outcomes }
  }
