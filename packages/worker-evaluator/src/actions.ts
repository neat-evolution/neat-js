import type {
  ConfigData,
  EvaluationOutcome,
  GenomeFactoryOptions,
  GenomeOptions,
  InitConfig,
} from '@neat-evolution/core'
import type { MetricRecord, MetricSinkConfig } from '@neat-evolution/telemetry'
import {
  createMessage,
  type WorkerMessage,
} from '@neat-evolution/worker-runtime'

export enum ActionType {
  INIT_EVALUATOR = 'INIT_EVALUATOR',
  INIT_GENOME_FACTORY = 'INIT_GENOME_FACTORY',
  REQUEST_EVALUATE_GENOME = 'REQUEST_EVALUATE_GENOME',
  REQUEST_EVALUATE_INDEPENDENT_BATCH = 'REQUEST_EVALUATE_INDEPENDENT_BATCH',
  REQUEST_EVALUATE_GROUP = 'REQUEST_EVALUATE_GROUP',
  RECORD_METRICS = 'RECORD_METRICS',
  TERMINATE = 'TERMINATE',
}

export interface InitPayload {
  algorithmModuleSpecifier: string
  executorModuleSpecifier: string
  taskModuleSpecifier: string
  taskData: unknown
  executorCacheMaxSize?: number
  /** Serialized metric-sink config used for buffered worker delivery. */
  metricSinkConfig?: MetricSinkConfig
  /** Map of runtime-option fields to module specifiers for worker hydration. */
  runtimeModuleSpecifiers?: Record<string, string>
  /** Serializable runtime data merged into EnvironmentRuntimeOptions on workers.
   *  Use for factory options and config blobs (functions go via runtimeModuleSpecifiers). */
  runtimeData?: Record<string, unknown>
}

export interface InitGenomeFactoryPayload<
  CD extends ConfigData = ConfigData,
  GO extends GenomeOptions = GenomeOptions,
> {
  configData: CD
  genomeOptions: GO
  initConfig: InitConfig
}

export interface EvaluateGenomePayload {
  genomeOptions: GenomeFactoryOptions
  seed?: string | undefined
}

/** Enriched result from worker genome evaluation.
 *  Vanilla evaluation returns only `fitness`. When training plugins are active,
 *  the worker may also return writeback data and telemetry. */
export interface EvaluateGenomeResult {
  outcome: EvaluationOutcome
}

export interface EvaluateEntriesPayload {
  genomeOptions: Array<GenomeFactoryOptions>
  seed?: string | undefined
}

export interface EvaluateIndependentBatchPayload
  extends EvaluateEntriesPayload {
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
  finalizationMs: number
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
export type EvaluateGroupPayload = EvaluateEntriesPayload
export type EvaluateGroupResult = EvaluateEntriesResult

export type InitAction = WorkerMessage<InitPayload, undefined>

export type InitSuccessAction = WorkerMessage<null, null>

export type TerminateAction = WorkerMessage<null, null>

// Action creators for worker-evaluator
export const initEvaluator = createMessage<InitPayload, undefined>(
  ActionType.INIT_EVALUATOR
)

export const initGenomeFactory = createMessage<InitGenomeFactoryPayload, null>(
  ActionType.INIT_GENOME_FACTORY
)

export const requestEvaluateGenome = createMessage<
  EvaluateGenomePayload,
  EvaluateGenomeResult
>(ActionType.REQUEST_EVALUATE_GENOME)

export const requestEvaluateIndependentBatch = createMessage<
  EvaluateIndependentBatchPayload,
  EvaluateIndependentBatchResult
>(ActionType.REQUEST_EVALUATE_INDEPENDENT_BATCH)

export const requestEvaluateGroup = createMessage<
  EvaluateGroupPayload,
  EvaluateGroupResult
>(ActionType.REQUEST_EVALUATE_GROUP)

export interface RecordMetricsPayload {
  records: MetricRecord[]
}

export const recordMetrics = createMessage<RecordMetricsPayload, void>(
  ActionType.RECORD_METRICS
)

export const terminate = createMessage<null, null>(
  ActionType.TERMINATE,
  () => null
)
