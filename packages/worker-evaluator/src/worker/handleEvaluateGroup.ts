import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import type { WorkerContext } from '@neat-evolution/worker-actions'

import type { EvaluateGroupPayload, EvaluateGroupResult } from '../actions.js'
import { createBoundContext } from './createBoundContext.js'
import { createCachedExecutorEntry } from './createCachedExecutorEntry.js'
import type { ThreadContext } from './ThreadContext.js'

export type HandleEvaluateGroupFn = (
  options: EvaluateGroupPayload,
  context: ThreadContext & Partial<WorkerContext>
) => Promise<EvaluateGroupResult>

export const handleEvaluateGroup: HandleEvaluateGroupFn = async (
  options,
  context
) => {
  const { genomeOptions, seed } = options
  if (context.threadInfo == null) {
    throw new Error('handleEvaluateGroup threadInfo not initialized')
  }
  if (context.genomeFactoryConfig == null) {
    throw new Error('genomeFactoryConfig not initialized')
  }

  const boundContext = createBoundContext({
    send: context.send,
    call: context.call,
    stats: context.stats,
    rng: createRNG(seed),
  })
  const executors: StaticExecutor[] = genomeOptions.map((options, index) => {
    const { executor } = createCachedExecutorEntry(options, context, {
      // A group participant owns one executor lifecycle. Reusing by serialized
      // genome value can collapse distinct participants and leaks trainable
      // lifetime state across interactions.
      cache: false,
    })
    boundContext.executorMap.set(executor, index)
    return executor
  })
  const { environment } = context.threadInfo

  let fitnessScores: number[]
  if (environment.isAsync) {
    if (environment.evaluateGroupAsync == null) {
      throw new Error('evaluateGroupAsync not implemented on environment')
    }
    fitnessScores = await environment.evaluateGroupAsync(
      executors,
      boundContext
    )
  } else {
    if (environment.evaluateGroup == null) {
      throw new Error('evaluateGroup not implemented on environment')
    }
    fitnessScores = environment.evaluateGroup(executors, boundContext)
  }

  return { outcomes: await boundContext.finalize(fitnessScores) }
}
