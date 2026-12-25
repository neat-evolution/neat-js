import { createBoundContext } from '@neat-evolution/evaluator'
import { createRNG } from '@neat-evolution/utils'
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

  const { environment } = context.threadInfo
  const executor = createWorkerExecutor(genomeFactoryOptions, context)
  const boundContext = createBoundContext(
    { telemetry: context.telemetry, rng: createRNG(seed) },
    [executor]
  )

  // evaluate the genome
  let fitness: number

  // allow for different types of environments
  if (environment.isAsync) {
    fitness = await environment.evaluateAsync(executor, boundContext)
  } else {
    fitness = environment.evaluate(executor, boundContext)
  }

  const outcome = (await boundContext.finalize([fitness]))[0]
  if (outcome == null) throw new Error('Missing independent outcome')
  return { outcome }
}
