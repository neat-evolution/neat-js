import type { Executor } from '@neat-evolution/executor'
import type { PartialEvaluationContext } from './EnvironmentRuntimeOptions.js'

export type EvaluationAgentOptions = Record<string, unknown>

export type EvaluationAgentFactory<
  TAgent = unknown,
  TFactoryOptions = EvaluationAgentOptions,
  TExecutor extends Executor = Executor,
> = (
  executor: TExecutor,
  options: TFactoryOptions,
  context?: PartialEvaluationContext
) => TAgent
