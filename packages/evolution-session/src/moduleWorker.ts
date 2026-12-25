import { registerEvaluator } from '@neat-evolution/worker-evaluator'
import { registerReproducer } from '@neat-evolution/worker-reproducer'
import { Handler } from '@neat-evolution/worker-runtime'

import { startWorker } from './startWorker.js'

const handler = new Handler()
handler.register(startWorker, async (start) => {
  const { config, genomeOptions, initConfig, metrics } = start
  const algorithm = {
    ...(await import(/* @vite-ignore */ start.algorithmModuleSpecifier)),
    enableCustomState: start.enableCustomState,
  }
  const { createEnvironment } = await import(
    /* @vite-ignore */ start.taskModuleSpecifier
  )
  const { createExecutor } = await import(
    /* @vite-ignore */ start.executorModuleSpecifier
  )
  const shared = { algorithm, config, genomeOptions, initConfig }
  registerReproducer(handler, shared)
  registerEvaluator(handler, {
    ...shared,
    environment: createEnvironment(start.taskData),
    createExecutor,
    ...(metrics != null ? { metrics } : {}),
  })
  return null
})
handler.ready()
