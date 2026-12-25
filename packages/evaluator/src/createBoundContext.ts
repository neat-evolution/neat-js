import type {
  EvaluationOutcome,
  EvaluationTelemetry,
} from '@neat-evolution/core'
import type { EvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'

export interface BoundContext extends EvaluationContext {
  /** Validate the scores and return one position-correlated outcome per executor. */
  finalize(fitnessScores: readonly number[]): Promise<EvaluationOutcome[]>
}

export interface BoundContextInit {
  telemetry?: MetricSink | undefined
  rng: RNG
}

/** Bind an evaluation context to the executors that take part, in score order. */
export function createBoundContext(
  { telemetry, rng }: BoundContextInit,
  executors: readonly StaticExecutor[]
): BoundContext {
  const telemetryByExecutor = new Map<StaticExecutor, EvaluationTelemetry>()
  let finalized = false

  return {
    ...(telemetry != null ? { telemetry } : {}),
    rng,

    recordTelemetry(executor: StaticExecutor, metric: string, value: unknown) {
      telemetryByExecutor.set(executor, {
        ...telemetryByExecutor.get(executor),
        [metric]: value,
      })
    },

    async finalize(fitnessScores: readonly number[]) {
      if (finalized) {
        throw new Error('Evaluation context already finalized')
      }
      finalized = true

      if (fitnessScores.length !== executors.length) {
        throw new Error(
          `Expected ${executors.length} fitness scores, received ${fitnessScores.length}`
        )
      }

      await telemetry?.flush?.()

      return executors.map((executor, index) => {
        const fitness = fitnessScores[index]
        if (fitness === undefined || !Number.isFinite(fitness)) {
          throw new Error(`Fitness must be finite at evaluation index ${index}`)
        }
        const values = telemetryByExecutor.get(executor)
        return values == null ? { fitness } : { fitness, telemetry: values }
      })
    },
  }
}
