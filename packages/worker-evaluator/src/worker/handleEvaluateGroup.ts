import { createBoundContext } from '@neat-evolution/evaluator'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import type { WorkerContext } from '@neat-evolution/worker-runtime'

import type { EvaluateGroupPayload, EvaluateGroupResult } from '../actions.js'
import { createWorkerExecutor } from './createWorkerExecutor.js'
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

  const executors: StaticExecutor[] = genomeOptions.map((options) =>
    createWorkerExecutor(options, context)
  )
  const boundContext = createBoundContext(
    { telemetry: context.telemetry, rng: createRNG(seed) },
    executors
  )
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
