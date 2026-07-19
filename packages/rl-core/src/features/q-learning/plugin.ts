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
import type { StepRolloutSegment } from '../rollout/StepRolloutBuffer.js'
import {
  createQLearningStepAgent,
  type QLearningStepAgentConfig,
} from './createQLearningStepAgent.js'
import type { QLearningTransition } from './types.js'

interface QLearningStepAgentFactoryOptions extends StepAgentFactoryOptions {
  config: QLearningStepAgentConfig
  inheritance?: LearningInheritance
}

function isQLearningStepAgentFactoryOptions(
  options: StepAgentFactoryOptions
): options is QLearningStepAgentFactoryOptions {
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
      'Q-learning step agent factory requires a TrainableExecutor'
    )
  }
  if (!isQLearningStepAgentFactoryOptions(options)) {
    throw new Error('Q-learning step agent factory requires { config }')
  }
  if (context == null) {
    throw new Error('Q-learning step agent factory requires context with rng')
  }

  const { config } = options

  if (resolveLearningInheritance(options.inheritance) === 'lamarckian') {
    context.scheduleWriteback?.(executor)
  }

  const onSegmentTrained = (
    segment: StepRolloutSegment<QLearningTransition>
  ): void => {
    context.telemetry?.record('step.ql.segmentTrained', {
      transitions: segment.transitions.length,
      completedBy: segment.completedBy,
      episodeIndex: segment.episodeIndex,
    })
    config.onSegmentTrained?.(segment)
  }

  const agentRng = context.rng.derive('ql-agent')

  const agent = createQLearningStepAgent(
    executor,
    {
      ...config,
      onSegmentTrained,
    },
    agentRng.gen
  )
  context.scheduleEvaluationFinalizer?.(executor, () => agent.finalize())
  return agent
}

export default createStepAgent
