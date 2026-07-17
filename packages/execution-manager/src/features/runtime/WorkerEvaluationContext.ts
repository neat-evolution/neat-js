import type { StaticExecutor } from '@neat-evolution/executor'
import type { WorkerMessage } from '@neat-evolution/worker-actions'
import type { BaseEvaluationContext } from './EnvironmentRuntimeOptions.js'

export interface WorkerEvaluationContext extends BaseEvaluationContext {
  /** Fire-and-forget message to main thread. */
  send(message: WorkerMessage): void
  /** RPC call to main thread. */
  call<R = unknown>(
    message: WorkerMessage,
    options?: { timeout?: number }
  ): Promise<R>

  /** Stage Lamarckian writeback for an executor. The evaluator captures it after finalizers.
   *  Multiple calls for the same executor are idempotent (Set semantics).
   *  The generation transaction applies it only after full result validation. */
  scheduleWriteback(executor: StaticExecutor): void

  /** Register end-of-evaluation work that must run before Lamarckian writeback. */
  scheduleEvaluationFinalizer(
    executor: StaticExecutor,
    callback: () => void | Promise<void>
  ): void

  /** Register a callback fired after finalizers and writeback capture. */
  onFitness(executor: StaticExecutor, callback: (fitness: number) => void): void

  /** Record one structured-cloneable telemetry value for an executor. */
  recordTelemetry(
    executor: StaticExecutor,
    metric: string,
    value: unknown
  ): void

  /** Map of executor → genomeEntry. Populated by the evaluator infrastructure.
   *  Used by the engine for writeback correlation. Available to factories for lookup. */
  executorMap: ReadonlyMap<StaticExecutor, unknown>
}
