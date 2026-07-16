import { createRNG } from '@neat-evolution/utils'
import type { WorkerContext } from '@neat-evolution/worker-actions'

import type { EvaluateGenomePayload, EvaluateGenomeResult } from '../actions.js'

import { createBoundContext } from './createBoundContext.js'
import { createCachedExecutorEntry } from './createCachedExecutorEntry.js'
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

  const rng = createRNG(seed)
  const { environment } = context.threadInfo

  // Create a bound context for this evaluation
  const boundContext = createBoundContext({
    send: context.send,
    call: context.call,
    stats: context.stats,
    rng,
  })

  const { executor } = createCachedExecutorEntry(
    genomeFactoryOptions,
    context,
    { cache: false }
  )

  // Register executor in the bound context for writeback correlation
  boundContext.executorMap.set(executor, 0)

  // evaluate the genome
  let fitness: number

  // allow for different types of environments
  if (environment.isAsync) {
    fitness = await environment.evaluateAsync(executor, boundContext)
  } else {
    fitness = environment.evaluate(executor, boundContext)
  }

  // Finalize evaluation, flush writebacks, then fire onFitness callbacks
  const writebacks = boundContext.flush()
  boundContext.fireFitnessCallbacks(fitness)

  const result: EvaluateGenomeResult = { fitness }

  // Extract writeback payload for this executor (index 0)
  if (writebacks != null) {
    const payload = writebacks.get(0)
    if (payload != null) {
      result.writebackPayload = payload
    }
  }

  return result
}
