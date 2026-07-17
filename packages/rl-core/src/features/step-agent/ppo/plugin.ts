import {
  LEARNER_UPDATE_METRIC,
  type LearnerUpdateMetrics,
  type LearningInheritance,
  PPO_TARGET_KL_EARLY_STOP_METRIC,
  type PPOTargetKLEarlyStopMetrics,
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
  createPPOStepAgent,
  type PPOStepAgentConfig,
} from './createPPOStepAgent.js'

interface PPOStepAgentFactoryOptions extends StepAgentFactoryOptions {
  config: PPOStepAgentConfig
  inheritance?: LearningInheritance
}

function isPPOStepAgentFactoryOptions(
  options: StepAgentFactoryOptions
): options is PPOStepAgentFactoryOptions {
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
    throw new Error('PPO step agent factory requires a TrainableExecutor')
  }
  if (!isPPOStepAgentFactoryOptions(options)) {
    throw new Error('PPO step agent factory requires { config }')
  }
  if (context == null) {
    throw new Error('PPO step agent factory requires context with rng')
  }

  const { config } = options
  if (resolveLearningInheritance(options.inheritance) === 'lamarckian') {
    context.scheduleWriteback?.(executor)
  }

  const agentRng = context.rng.derive('ppo-agent')
  const learnerUpdates: LearnerUpdateMetrics[] = []
  const targetKLEarlyStops: PPOTargetKLEarlyStopMetrics[] = []
  const agent = createPPOStepAgent(executor, config, agentRng.gen, {
    onUpdate(update) {
      learnerUpdates.push(update)
      if (context.stats?.wants(LEARNER_UPDATE_METRIC) === true) {
        context.stats.record(LEARNER_UPDATE_METRIC, update)
      }
    },
    onTargetKLEarlyStop(metrics) {
      targetKLEarlyStops.push(metrics)
      if (context.stats?.wants(PPO_TARGET_KL_EARLY_STOP_METRIC) === true) {
        context.stats.record(PPO_TARGET_KL_EARLY_STOP_METRIC, metrics)
      }
    },
  })
  context.scheduleEvaluationFinalizer?.(executor, () => {
    agent.finalize()
    context.recordTelemetry?.(executor, 'learner-updates', [...learnerUpdates])
    context.recordTelemetry?.(executor, 'ppo-target-kl-early-stops', [
      ...targetKLEarlyStops,
    ])
  })
  return agent
}

export default createStepAgent
