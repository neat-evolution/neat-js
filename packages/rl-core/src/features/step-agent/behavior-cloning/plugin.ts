import {
  LEARNER_UPDATE_METRIC,
  type LearnerUpdateMetrics,
  type LearningInheritance,
  resolveLearningInheritance,
} from '@neat-evolution/evaluation-runtime'
import type { Executor } from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import type {
  StepAgentContext,
  StepAgentFactory,
  StepAgentFactoryOptions,
} from '../core/index.js'
import {
  type BehaviorCloningStepAgentConfig,
  createBehaviorCloningStepAgent,
} from './createBehaviorCloningStepAgent.js'

interface BehaviorCloningStepAgentFactoryOptions
  extends StepAgentFactoryOptions {
  config: BehaviorCloningStepAgentConfig
  inheritance?: LearningInheritance
}

function isBehaviorCloningStepAgentFactoryOptions(
  options: StepAgentFactoryOptions
): options is BehaviorCloningStepAgentFactoryOptions {
  return (
    'config' in options &&
    typeof options.config === 'object' &&
    options.config !== null
  )
}

export const createStepAgent: StepAgentFactory = (
  executor: Executor,
  options: StepAgentFactoryOptions,
  context?: StepAgentContext
) => {
  if (!isTrainableExecutor(executor)) {
    throw new Error(
      'Behavior cloning step agent factory requires a TrainableExecutor'
    )
  }
  if (!isBehaviorCloningStepAgentFactoryOptions(options)) {
    throw new Error('Behavior cloning step agent factory requires { config }')
  }

  if (resolveLearningInheritance(options.inheritance) === 'lamarckian') {
    context?.scheduleWriteback?.(executor)
  }

  const learnerUpdates: LearnerUpdateMetrics[] = []
  const agent = createBehaviorCloningStepAgent(
    executor,
    options.config,
    (update) => {
      learnerUpdates.push(update)
      if (context?.telemetry?.wants(LEARNER_UPDATE_METRIC) === true) {
        context.telemetry.record(LEARNER_UPDATE_METRIC, update)
      }
    }
  )
  context?.scheduleEvaluationFinalizer?.(executor, () => {
    agent.finalize()
    context.recordTelemetry?.(executor, 'learner-updates', [...learnerUpdates])
  })
  return agent
}

export default createStepAgent
