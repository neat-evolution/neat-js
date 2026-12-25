import type { InitConfig } from '@neat-evolution/core'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'

export type EnvironmentDescription = InitConfig

/** A task that scores networks. */
export interface Environment<EFO = unknown> {
  description: EnvironmentDescription
  /** What an `EnvironmentFactory` needs to make this environment again in a worker. */
  toFactoryOptions: () => EFO
  /** Use the async methods. `evaluateAsync` is then required. */
  isAsync: boolean
  evaluate: (
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ) => number
  evaluateAsync?: (
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ) => Promise<number>
  evaluateBatch?: (
    executors: StaticExecutor[],
    contexts?: readonly PartialEvaluationContext[]
  ) => number[]
  evaluateBatchAsync?: (
    executors: StaticExecutor[],
    contexts?: readonly PartialEvaluationContext[]
  ) => Promise<number[]>
  /** Evaluate participants together in one semantic interaction. */
  evaluateGroup?: (
    executors: StaticExecutor[],
    context?: PartialEvaluationContext
  ) => number[]
  /** Async semantic-group counterpart to `evaluateGroup`. */
  evaluateGroupAsync?: (
    executors: StaticExecutor[],
    context?: PartialEvaluationContext
  ) => Promise<number[]>
}
