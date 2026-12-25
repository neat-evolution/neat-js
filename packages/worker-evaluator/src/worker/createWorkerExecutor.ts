import type { GenomeFactoryOptions } from '@neat-evolution/core'
import type { Executor } from '@neat-evolution/executor'

import type { ThreadContext } from './ThreadContext.js'

/** Hydrate one genome and create a fresh executor for its phenotype. */
export const createWorkerExecutor = (
  genomeFactoryOptions: GenomeFactoryOptions,
  context: ThreadContext
): Executor => {
  if (context.threadInfo == null) {
    throw new Error('createWorkerExecutor threadInfo not initialized')
  }
  if (context.genomeFactoryConfig == null) {
    throw new Error('genomeFactoryConfig not initialized')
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
  return createExecutor(createPhenotype(genome as never))
}
