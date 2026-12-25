import { createWorkerMetricSink } from '@neat-evolution/telemetry'
import type { WorkerContext } from '@neat-evolution/worker-runtime'
import type { InitPayload } from '../actions.js'
import { recordMetrics } from '../actions.js'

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
    metricSinkConfig,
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

  // Buffer worker metrics and bridge bounded batches to the main thread.
  if (metricSinkConfig != null) {
    const send = context.send
    context.telemetry = createWorkerMetricSink(metricSinkConfig, (records) => {
      send(recordMetrics({ records: [...records] }))
    })
  }

  const environment = createEnvironment(taskData)

  context.threadInfo = {
    createConfig,
    createExecutor,
    createGenome,
    createPhenotype,
    createState,
    environment,
  }

  return undefined
}
