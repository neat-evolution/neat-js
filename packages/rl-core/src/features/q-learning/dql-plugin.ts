import {
  type LearningInheritance,
  resolveLearningInheritance,
} from '@neat-evolution/evaluation-runtime'
import type { Executor } from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import type {
  StepAgentContext,
  StepAgentFactory,
  StepAgentFactoryOptions,
} from '../../index.js'
import {
  createDeepQLearningStepAgent,
  type DeepQLearningStepAgentConfig,
} from './createDeepQLearningStepAgent.js'

interface DeepQLearningStepAgentFactoryOptions extends StepAgentFactoryOptions {
  config: DeepQLearningStepAgentConfig
  inheritance?: LearningInheritance
}

function isDeepQLearningStepAgentFactoryOptions(
  options: StepAgentFactoryOptions
): options is DeepQLearningStepAgentFactoryOptions {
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
    throw new Error('DQL step agent factory requires a TrainableExecutor')
  }
  if (!isDeepQLearningStepAgentFactoryOptions(options)) {
    throw new Error('DQL step agent factory requires { config }')
  }
  if (context == null) {
    throw new Error('DQL step agent factory requires context with rng')
  }

  const { config } = options

  if (resolveLearningInheritance(options.inheritance) === 'lamarckian') {
    context.scheduleWriteback?.(executor)
  }

  const agentRng = context.rng.derive('dql-agent')
  const agent = createDeepQLearningStepAgent(executor, config, agentRng.gen)
  context.scheduleEvaluationFinalizer?.(executor, () => agent.finalize())
  return agent
}

export default createStepAgent
