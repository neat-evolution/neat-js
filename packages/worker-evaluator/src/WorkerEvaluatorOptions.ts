import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { MetricSink } from '@neat-evolution/telemetry'

export interface WorkerEvaluatorOptions {
  /** Module that exports the algorithm. Required on web for Vite compatibility. */
  algorithmModuleSpecifier?: string

  /** Module that exports createEnvironment. */
  taskModuleSpecifier: string

  /** Module that exports createExecutor. */
  executorModuleSpecifier: string

  /** Population.size */
  taskCount: number

  /** os.cpus() */
  threadCount: number

  /**
   * Evaluation schedule used to orchestrate genome evaluation.
   * Defaults to IndependentEvaluationSchedule if not provided.
   */
  schedule?: EvaluationSchedule

  /**
   * URL to the worker script. Required for Vite compatibility.
   * In Vite, use: new URL('./path/to/workerEvaluatorScript.js', import.meta.url)
   * directly at the call site to ensure proper bundling.
   */
  workerScriptUrl?: URL | string

  /** Optional sink for evaluation metrics.
   *  Workers hydrate its config and bridge bounded record batches back. */
  telemetry?: MetricSink

  /** Enable verbose logging */
  verbose?: boolean

  /** Finite deadline applied to worker RPC. Defaults to 60 seconds. */
  callTimeoutMs?: number

  /** Deadline for every worker to report ready. Defaults to 30 seconds. */
  startupTimeoutMs?: number

  /** Deadline for graceful shutdown before cancellation. Defaults to 30 seconds. */
  shutdownTimeoutMs?: number

  /** Cancels active evaluation and quarantines its worker. */
  signal?: AbortSignal
}
