import type { GenomeOptions, InitConfig } from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { MetricSinkConfig } from '@neat-evolution/telemetry'
import {
  type EvaluatorParts,
  registerEvaluator,
} from '@neat-evolution/worker-evaluator'
import { registerReproducer } from '@neat-evolution/worker-reproducer'
import { createMessage, type HandlerBase } from '@neat-evolution/worker-runtime'

/** Everything a worker needs besides its own code. */
export interface WorkerSettings {
  /** The id of the algorithm. */
  algorithm: string
  /** From `environment.toFactoryOptions()`. */
  environment: unknown
  config: unknown
  genomeOptions: GenomeOptions
  initConfig: InitConfig
  metrics?: MetricSinkConfig
}

/** The first message that a session sends to a worker. */
export const startWorker = createMessage<WorkerSettings, null>('START_WORKER')

/** Answers `startWorker`, and from then on scores and breeds for that session. */
export function registerWorker(
  handler: HandlerBase,
  algorithms: ReadonlyArray<EvaluatorParts['algorithm']>,
  createEnvironment: (options: unknown) => Environment
): void {
  handler.register(startWorker, (settings, { message }) => {
    const { algorithm: id, config, genomeOptions, initConfig } = settings
    const algorithm = algorithms.find((candidate) => candidate.id === id)
    if (algorithm == null) {
      const served = algorithms.map((candidate) => candidate.id).join(', ')
      throw new Error(
        `The worker file does not serve the algorithm ${id}. It serves: ${served}.`
      )
    }
    const parts = { algorithm, config, genomeOptions, initConfig }
    const environment = createEnvironment(settings.environment)
    const session = handler.channel(message.meta?.channel ?? '')
    registerReproducer(session, parts)
    registerEvaluator(session, {
      ...parts,
      environment,
      ...(settings.metrics != null ? { metrics: settings.metrics } : {}),
    })
    return null
  })
}
