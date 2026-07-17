import type { WorkerContext } from '@neat-evolution/worker-runtime'

import type { InitGenomeFactoryPayload } from '../actions.js'

import type { ThreadContext } from './ThreadContext.js'

export type HandleInitGenomeFn = (
  payload: InitGenomeFactoryPayload,
  context: ThreadContext & Partial<WorkerContext>
) => Promise<void>

export const handleInitGenomeFactory: HandleInitGenomeFn = async (
  { configData, genomeOptions, initConfig },
  context
) => {
  if (context.threadInfo == null) {
    throw new Error('handleInitGenomeFactory threadInfo not initialized')
  }

  const configProvider = context.threadInfo.createConfig(configData)
  const stateProvider = context.threadInfo.createState()

  context.genomeFactoryConfig = {
    configProvider,
    stateProvider,
    genomeOptions,
    initConfig,
  }
  context.executorCache = undefined

  if (context.send == null) {
    throw new Error('send not properly added to context')
  }
  // FIXME: should this just be handled by returning true?
}
