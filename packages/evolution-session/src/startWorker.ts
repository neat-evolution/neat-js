import type { GenomeOptions, InitConfig } from '@neat-evolution/core'
import type { MetricSinkConfig } from '@neat-evolution/telemetry'
import { createMessage } from '@neat-evolution/worker-runtime'

export interface StartWorkerPayload {
  algorithmModuleSpecifier: string
  executorModuleSpecifier: string
  taskModuleSpecifier: string
  taskData: unknown
  enableCustomState: boolean
  config: unknown
  genomeOptions: GenomeOptions
  initConfig: InitConfig
  metrics?: MetricSinkConfig
}

export const startWorker = createMessage<StartWorkerPayload, null>(
  'START_WORKER'
)
