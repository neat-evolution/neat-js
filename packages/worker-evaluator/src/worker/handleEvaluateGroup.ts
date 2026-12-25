import { scoreGroup } from '@neat-evolution/evaluator'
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

  const outcomes = await scoreGroup(
    context.threadInfo.environment,
    genomeOptions.map((options) => createWorkerExecutor(options, context)),
    context.telemetry,
    seed
  )
  return { outcomes }
}
