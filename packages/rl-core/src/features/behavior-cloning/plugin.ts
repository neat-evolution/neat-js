import type { Executor } from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import type {
  StepAgentContext,
  StepAgentFactory,
  StepAgentFactoryOptions,
} from '../../index.js'
import {
  type BehaviorCloningStepAgentConfig,
  createBehaviorCloningStepAgent,
} from './createBehaviorCloningStepAgent.js'

interface BehaviorCloningStepAgentFactoryOptions
  extends StepAgentFactoryOptions {
  config: BehaviorCloningStepAgentConfig
  isLamarckian?: boolean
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

  if (options.isLamarckian !== false) {
    context?.scheduleWriteback?.(executor)
  }

  const agent = createBehaviorCloningStepAgent(executor, options.config)
  context?.scheduleEvaluationFinalizer?.(executor, () => agent.finalize())
  return agent
}

export default createStepAgent
