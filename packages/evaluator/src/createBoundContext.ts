import type {
  EvaluationOutcome,
  EvaluationTelemetry,
} from '@neat-evolution/core'
import type { WorkerEvaluationContext } from '@neat-evolution/execution-manager'
import type {
  StaticExecutor,
  TrainableExecutor,
} from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import type { StatsRecorder } from '@neat-evolution/stats'
import type { RNG } from '@neat-evolution/utils'
import type { WorkerMessage } from '@neat-evolution/worker-runtime'

export interface BoundContext extends WorkerEvaluationContext {
  /** Mutable executor map for registration during evaluation setup. */
  executorMap: Map<StaticExecutor, unknown>
  /** Finalize each executor and return position-correlated enriched outcomes. */
  finalize(fitnessScores: readonly number[]): Promise<EvaluationOutcome[]>
}

/** Options accepted by createBoundContext. Uses a non-generic call signature
 *  to avoid variance mismatches between WorkerContext and WorkerEvaluationContext. */
export interface BoundContextInit {
  send?: ((message: WorkerMessage) => void) | undefined
  call?:
    | ((
        message: WorkerMessage,
        options?: { timeout?: number }
      ) => Promise<unknown>)
    | undefined
  stats?: StatsRecorder | undefined
  rng: RNG
}

export function createBoundContext(
  baseContext: BoundContextInit
): BoundContext {
  const executorMap = new Map<StaticExecutor, unknown>()
  const scheduledWritebacks = new Set<StaticExecutor>()
  const evaluationFinalizers = new Map<
    StaticExecutor,
    Set<() => void | Promise<void>>
  >()
  const fitnessCallbacks = new Map<
    StaticExecutor,
    Array<(fitness: number) => void>
  >()
  const telemetryByExecutor = new Map<StaticExecutor, EvaluationTelemetry>()
  let finalized = false

  const executorEntries = (): Array<[StaticExecutor, number]> => {
    const entries: Array<[StaticExecutor, number]> = []
    for (const [executor, rawIndex] of executorMap) {
      if (
        typeof rawIndex !== 'number' ||
        !Number.isInteger(rawIndex) ||
        rawIndex < 0
      ) {
        throw new Error('Executor is missing a valid evaluation index')
      }
      entries.push([executor, rawIndex])
    }
    entries.sort((a, b) => a[1] - b[1])
    return entries
  }

  return {
    send: baseContext.send ?? (() => {}),
    call: (baseContext.call ??
      (() =>
        Promise.reject(
          new Error('call not available')
        ))) as BoundContext['call'],
    ...(baseContext.stats != null ? { stats: baseContext.stats } : {}),
    rng: baseContext.rng,
    executorMap,

    scheduleWriteback(executor: StaticExecutor) {
      if (isTrainableExecutor(executor)) {
        scheduledWritebacks.add(executor as TrainableExecutor)
      }
    },

    scheduleEvaluationFinalizer(
      executor: StaticExecutor,
      callback: () => void | Promise<void>
    ) {
      let finalizers = evaluationFinalizers.get(executor)
      if (finalizers == null) {
        finalizers = new Set()
        evaluationFinalizers.set(executor, finalizers)
      }
      finalizers.add(callback)
    },

    onFitness(executor: StaticExecutor, callback: (fitness: number) => void) {
      let callbacks = fitnessCallbacks.get(executor)
      if (callbacks == null) {
        callbacks = []
        fitnessCallbacks.set(executor, callbacks)
      }
      callbacks.push(callback)
    },

    recordTelemetry(executor: StaticExecutor, metric: string, value: unknown) {
      const telemetry = telemetryByExecutor.get(executor)
      telemetryByExecutor.set(executor, {
        ...telemetry,
        [metric]: value,
      })
    },

    async finalize(fitnessScores: readonly number[]) {
      if (finalized) {
        throw new Error('Evaluation context already finalized')
      }
      finalized = true

      const entries = executorEntries()
      if (fitnessScores.length !== entries.length) {
        throw new Error(
          `Expected ${entries.length} fitness scores, received ${fitnessScores.length}`
        )
      }

      for (const [executor] of entries) {
        const finalizers = evaluationFinalizers.get(executor)
        if (finalizers == null) continue
        for (const finalize of finalizers) {
          await finalize()
        }
      }

      const outcomes: EvaluationOutcome[] = new Array(entries.length)
      for (const [executor, index] of entries) {
        const fitness = fitnessScores[index]
        if (fitness === undefined || !Number.isFinite(fitness)) {
          throw new Error(`Fitness must be finite at evaluation index ${index}`)
        }
        const outcome: EvaluationOutcome = { fitness }
        if (
          scheduledWritebacks.has(executor) &&
          isTrainableExecutor(executor)
        ) {
          const update = executor.getGenomeUpdate?.()
          if (update == null) {
            throw new Error(
              'Scheduled Lamarckian writeback requires a genome-backed trainable executor'
            )
          }
          outcome.writeback = update
        }
        const telemetry = telemetryByExecutor.get(executor)
        if (telemetry != null) {
          outcome.telemetry = telemetry
        }
        outcomes[index] = outcome
      }

      for (const [executor, index] of entries) {
        const fitness = fitnessScores[index]
        if (fitness === undefined) continue
        const callbacks = fitnessCallbacks.get(executor)
        if (callbacks == null) continue
        for (const callback of callbacks) {
          callback(fitness)
        }
      }

      evaluationFinalizers.clear()
      scheduledWritebacks.clear()
      fitnessCallbacks.clear()
      telemetryByExecutor.clear()
      return outcomes
    },
  }
}
