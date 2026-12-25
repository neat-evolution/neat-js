import { scoreIndependent } from '@neat-evolution/evaluator'
import type { WorkerContext } from '@neat-evolution/worker-runtime'

import type { EvaluateGenomePayload, EvaluateGenomeResult } from '../actions.js'

import { createWorkerExecutor } from './createWorkerExecutor.js'
import type { ThreadContext } from './ThreadContext.js'

export type HandleEvaluateGenomeFn = (
  options: EvaluateGenomePayload,
  context: ThreadContext & Partial<WorkerContext>
) => Promise<EvaluateGenomeResult>

export const handleEvaluateGenome: HandleEvaluateGenomeFn = async (
  options,
  context
) => {
  const { genomeOptions: genomeFactoryOptions, seed } = options
  if (context.threadInfo == null) {
    throw new Error('handleEvaluateGenome threadInfo not initialized')
  }
  if (context.genomeFactoryConfig == null) {
    throw new Error('genomeFactoryConfig not initialized')
  }

  const outcome = await scoreIndependent(
    context.threadInfo.environment,
    createWorkerExecutor(genomeFactoryOptions, context),
    context.telemetry,
    seed
  )
  return { outcome }
}
