import type { EnvironmentRuntimeOptions } from '@neat-evolution/evaluation-runtime'
import { createWorkerStatsRecorder } from '@neat-evolution/stats'
import type { WorkerContext } from '@neat-evolution/worker-runtime'
import type { InitPayload } from '../actions.js'
import { recordStats } from '../actions.js'

import type { ThreadContext } from './ThreadContext.js'

export type HandleInitEvaluatorFn = (
  payload: InitPayload,
  context: ThreadContext & Partial<WorkerContext>
) => Promise<undefined>

export const handleInitEvaluator: HandleInitEvaluatorFn = async (
  {
    algorithmModuleSpecifier,
    taskModuleSpecifier,
    executorModuleSpecifier,
    taskData,
    executorCacheMaxSize,
    statsConfig,
    runtimeModuleSpecifiers,
    runtimeData,
  },
  context
) => {
  const { createConfig, createGenome, createPhenotype, createState } =
    await import(/* @vite-ignore */ algorithmModuleSpecifier)
  const { createEnvironment } = await import(
    /* @vite-ignore */ taskModuleSpecifier
  )
  const { createExecutor } = await import(
    /* @vite-ignore */ executorModuleSpecifier
  )

  // FIXME: should this just be handled by returning true?
  if (context.send == null) {
    throw new Error('send not properly added to context')
  }

  // Build init options for the environment
  const runtimeOptions: EnvironmentRuntimeOptions = {}

  // Create worker-side stats recorder that bridges to main thread
  if (statsConfig != null) {
    const send = context.send
    context.stats = createWorkerStatsRecorder(statsConfig, (metric, value) => {
      send(recordStats({ metric, value }))
    })
  }

  // Merge serializable runtime data (factory options, config blobs)
  if (runtimeData != null) {
    Object.assign(runtimeOptions, runtimeData)
  }

  // Hydrate each declared runtime field from its module.
  if (runtimeModuleSpecifiers != null) {
    for (const [field, moduleSpecifier] of Object.entries(
      runtimeModuleSpecifiers
    )) {
      const mod = await import(/* @vite-ignore */ moduleSpecifier)
      const hydratedValue = mod.default ?? mod[field]
      if (hydratedValue == null) {
        throw new Error(`${moduleSpecifier} must export default or ${field}`)
      }
      runtimeOptions[field] = hydratedValue
    }
  }

  const environment = createEnvironment(taskData, runtimeOptions)

  context.threadInfo = {
    createConfig,
    createExecutor,
    createGenome,
    createPhenotype,
    createState,
    environment,
    ...(executorCacheMaxSize != null ? { executorCacheMaxSize } : {}),
  }

  return undefined
}
