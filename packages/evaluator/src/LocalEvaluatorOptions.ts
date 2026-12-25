import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { ExecutorFactory } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'

export interface LocalEvaluatorOptions {
  /** Which organisms are scored together. Each one alone by default. */
  schedule?: EvaluationSchedule
  /** Receives the metrics that the environment records. */
  telemetry?: MetricSink
  /** Turns a phenotype into a network. The library's own by default. */
  createExecutor?: ExecutorFactory
}
