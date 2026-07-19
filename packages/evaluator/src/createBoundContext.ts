import type {
  EvaluationOutcome,
  EvaluationTelemetry,
  LearningEvaluation,
} from '@neat-evolution/core'
import type { EvaluationContext } from '@neat-evolution/evaluation-runtime'
import type {
  RedevelopedExecutorCandidate,
  StaticExecutor,
  TrainableExecutor,
} from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'

export interface BoundContext extends EvaluationContext {
  /** Mutable executor map for registration during evaluation setup. */
  executorMap: Map<StaticExecutor, unknown>
  /** Finalize each executor and return position-correlated enriched outcomes. */
  finalize(fitnessScores: readonly number[]): Promise<EvaluationOutcome[]>
}

export interface BoundContextInit {
  telemetry?: MetricSink | undefined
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
  const candidates = new Map<StaticExecutor, RedevelopedExecutorCandidate>()
  const learningByExecutor = new Map<StaticExecutor, LearningEvaluation>()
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
    ...(baseContext.telemetry != null
      ? { telemetry: baseContext.telemetry }
      : {}),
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

    createRedevelopedCandidate(executor: StaticExecutor) {
      const existing = candidates.get(executor)
      if (existing != null) return existing
      if (!isTrainableExecutor(executor)) {
        throw new Error('Candidate redevelopment requires a trainable executor')
      }
      const candidate = executor.createRedevelopedCandidate()
      candidates.set(executor, candidate)
      const development = executor.getDevelopmentMetrics()
      const telemetry = telemetryByExecutor.get(executor)
      telemetryByExecutor.set(executor, {
        ...telemetry,
        'development-epoch': development,
      })
      return candidate
    },

    recordLearningPhaseScores(executor, scores) {
      if (
        !Number.isFinite(scores.onlineAdaptationScore) ||
        (scores.learnedFixedTopologyScore != null &&
          !Number.isFinite(scores.learnedFixedTopologyScore)) ||
        !Number.isFinite(scores.redevelopedFinalScore)
      ) {
        throw new Error('Learning phase scores must be finite')
      }
      const candidate = candidates.get(executor)
      if (candidate == null) {
        throw new Error('Learning phase scores require a redeveloped candidate')
      }
      if (learningByExecutor.has(executor)) {
        throw new Error('Learning phase scores already recorded')
      }
      learningByExecutor.set(executor, {
        ...scores,
        candidateId: candidate.id,
        candidateUpdate: candidate.update,
      })
      const telemetry = telemetryByExecutor.get(executor)
      telemetryByExecutor.set(executor, {
        ...telemetry,
        'learning-phases': {
          onlineAdaptationScore: scores.onlineAdaptationScore,
          ...(scores.learnedFixedTopologyScore == null
            ? {}
            : {
                learnedFixedTopologyScore: scores.learnedFixedTopologyScore,
              }),
          redevelopedFinalScore: scores.redevelopedFinalScore,
          candidateId: candidate.id,
        },
      })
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

      await baseContext.telemetry?.flush?.()

      const outcomes: EvaluationOutcome[] = new Array(entries.length)
      for (const [executor, index] of entries) {
        const fitness = fitnessScores[index]
        if (fitness === undefined || !Number.isFinite(fitness)) {
          throw new Error(`Fitness must be finite at evaluation index ${index}`)
        }
        const outcome: EvaluationOutcome = { fitness }
        const learning = learningByExecutor.get(executor)
        if (learning != null) {
          if (fitness !== learning.redevelopedFinalScore) {
            throw new Error(
              'Canonical fitness must equal the redeveloped final score'
            )
          }
          outcome.learning = learning
        } else if (candidates.has(executor)) {
          throw new Error(
            'Redeveloped candidate is missing learning phase scores'
          )
        }
        if (
          scheduledWritebacks.has(executor) &&
          isTrainableExecutor(executor)
        ) {
          const update =
            candidates.get(executor)?.update ?? executor.getGenomeUpdate?.()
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
      candidates.clear()
      learningByExecutor.clear()
      return outcomes
    },
  }
}
