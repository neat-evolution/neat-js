import type {
  EvaluationOutcome,
  GenomeFactoryOptions,
} from '@neat-evolution/core'
import type { MetricRecord } from '@neat-evolution/telemetry'
import { createMessage } from '@neat-evolution/worker-runtime'

export interface EvaluateGenomePayload {
  genomeOptions: GenomeFactoryOptions
  seed?: string | undefined
}

/** Position-correlated outcome of one worker genome evaluation. */
export interface EvaluateGenomeResult {
  outcome: EvaluationOutcome
}

export interface EvaluateEntriesPayload {
  genomeOptions: Array<GenomeFactoryOptions>
  seed?: string | undefined
}

export interface EvaluateIndependentBatchPayload extends EvaluateEntriesPayload {
  seeds?: Array<string | undefined>
}

export interface EvaluateEntriesResult {
  outcomes: EvaluationOutcome[]
}

export interface WorkerEvaluationPagePerformance {
  itemCount: number
  maximumLiveExecutors: number
  executorCreationMs: number
  evaluationMs: number
  elapsedMs: number
  rssStartBytes: number
  rssEndBytes: number
  maxObservedRssBytes: number
  heapUsedStartBytes: number
  heapUsedEndBytes: number
  maxObservedHeapUsedBytes: number
}

export interface EvaluateIndependentBatchResult extends EvaluateEntriesResult {
  performance: WorkerEvaluationPagePerformance
}

export interface RecordMetricsPayload {
  records: MetricRecord[]
}

export const requestEvaluateGenome = createMessage<
  EvaluateGenomePayload,
  EvaluateGenomeResult
>('REQUEST_EVALUATE_GENOME')

export const requestEvaluateIndependentBatch = createMessage<
  EvaluateIndependentBatchPayload,
  EvaluateIndependentBatchResult
>('REQUEST_EVALUATE_INDEPENDENT_BATCH')

export const requestEvaluateGroup = createMessage<
  EvaluateEntriesPayload,
  EvaluateEntriesResult
>('REQUEST_EVALUATE_GROUP')

export const recordMetrics = createMessage<RecordMetricsPayload, void>(
  'RECORD_METRICS'
)
