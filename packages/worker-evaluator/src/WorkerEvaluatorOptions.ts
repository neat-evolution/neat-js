import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { StatsRecorder } from '@neat-evolution/stats'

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
   * @deprecated Mutable executor reuse is disabled until executors expose an
   * explicit lifecycle reset contract. This option is currently ignored.
   */
  executorCacheMaxSize?: number

  /**
   * URL to the worker script. Required for Vite compatibility.
   * In Vite, use: new URL('./path/to/workerEvaluatorScript.js', import.meta.url)
   * directly at the call site to ensure proper bundling.
   */
  workerScriptUrl?: URL | string

  /** Optional stats recorder for evaluation-level metrics.
   *  When provided, workers receive the recorder's `toJSON()` config
   *  and create a WorkerStatsRecorder that bridges records back. */
  stats?: StatsRecorder

  /** Map of runtime-option fields to module specifiers for worker hydration.
   *  Each entry is dynamically imported on the worker and injected into
   *  EnvironmentRuntimeOptions under the given field name. */
  runtimeModuleSpecifiers?: Record<string, string>

  /** Serializable runtime data merged into EnvironmentRuntimeOptions on workers.
   *  Use for factory options and config blobs (functions go via runtimeModuleSpecifiers). */
  runtimeData?: Record<string, unknown>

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
