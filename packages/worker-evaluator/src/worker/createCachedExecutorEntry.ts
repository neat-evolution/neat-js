import type { GenomeFactoryOptions } from '@neat-evolution/core'
import type { Executor } from '@neat-evolution/executor'

import type { ThreadContext } from './ThreadContext.js'

export interface CachedExecutorEntry {
  executor: Executor
}

export const createCachedExecutorEntry = (
  genomeFactoryOptions: GenomeFactoryOptions,
  context: ThreadContext,
  options: {
    cache: boolean
  }
): CachedExecutorEntry => {
  if (context.threadInfo == null) {
    throw new Error('createCachedExecutorEntry threadInfo not initialized')
  }
  if (context.genomeFactoryConfig == null) {
    throw new Error('genomeFactoryConfig not initialized')
  }

  if (options.cache) {
    throw new Error(
      'Executor reuse requires an explicit reset contract and is not supported'
    )
  }

  const { configProvider, stateProvider, genomeOptions, initConfig } =
    context.genomeFactoryConfig
  const { createGenome, createPhenotype, createExecutor } = context.threadInfo

  const genome = createGenome(
    configProvider,
    stateProvider as never,
    genomeOptions,
    initConfig,
    genomeFactoryOptions
  )
  const phenotype = createPhenotype(genome as never)
  const executor = createExecutor(phenotype)
  const created = {
    executor,
  }
  return created
}
