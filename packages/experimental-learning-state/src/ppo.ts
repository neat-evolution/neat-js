import {
  LEARNER_UPDATE_METRIC,
  type LearnerUpdateMetrics,
  PPO_TARGET_KL_EARLY_STOP_METRIC,
  type PPOTargetKLEarlyStopMetrics,
  resolveLearningInheritance,
} from '@neat-evolution/evaluation-runtime'
import type { Executor } from '@neat-evolution/executor'
import { isTrainableExecutor } from '@neat-evolution/executor'
import {
  createPPOStepAgent,
  type StepAgentContext,
  type StepAgentFactory,
  type StepAgentFactoryOptions,
} from '@neat-evolution/rl-core'
import { getExperimentalExecutorOwner } from './phenotypeBridge.js'
import {
  captureExperimentalPPOState,
  createInheritedPPOLearnerState,
  summarizeExperimentalPPOState,
} from './state.js'
import type { ExperimentalPPOAgentOptions } from './types.js'

function isExperimentalPPOAgentOptions(
  options: StepAgentFactoryOptions
): options is ExperimentalPPOAgentOptions {
  return (
    'config' in options &&
    typeof options.config === 'object' &&
    options.config !== null &&
    'experimentalState' in options &&
    typeof options.experimentalState === 'object' &&
    options.experimentalState !== null
  )
}

export const createStepAgent: StepAgentFactory = (
  executor: Executor,
  options: StepAgentFactoryOptions,
  context?: StepAgentContext
) => {
  if (!isTrainableExecutor(executor)) {
    throw new Error('Experimental PPO requires a TrainableExecutor')
  }
  if (!isExperimentalPPOAgentOptions(options)) {
    throw new Error(
      'Experimental PPO requires { config, inheritance, experimentalState }'
    )
  }
  if (context == null) {
    throw new Error('Experimental PPO requires an evaluation context')
  }
  const owner = getExperimentalExecutorOwner(executor)
  const sourceParameters = executor.getOwnedParameters()
  const probe = createPPOStepAgent(executor, options.config, () => 0.5)
  const initialState = createInheritedPPOLearnerState(
    probe.toJSON(),
    owner.getExperimentalPPOState(),
    options.experimentalState
  )
  const learnerUpdates: LearnerUpdateMetrics[] = []
  const targetKLEarlyStops: PPOTargetKLEarlyStopMetrics[] = []
  let transitionCount = 0
  const agentRng = context.rng.derive('experimental-ppo-agent')
  const agent = createPPOStepAgent(
    executor,
    options.config,
    agentRng.gen,
    {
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
    },
    initialState
  )

  if (resolveLearningInheritance(options.inheritance) === 'lamarckian') {
    context.scheduleWriteback?.(executor)
  }
  context.scheduleEvaluationFinalizer?.(executor, () => {
    agent.finalize()
    const state = captureExperimentalPPOState(
      agent.toJSON(),
      options.experimentalState
    )
    owner.stageExperimentalPPOState(sourceParameters, state)
    context.recordTelemetry?.(
      executor,
      'experimental-ppo-state',
      summarizeExperimentalPPOState(state, options.experimentalState)
    )
    context.recordTelemetry?.(executor, 'learner-updates', [...learnerUpdates])
    context.recordTelemetry?.(executor, 'ppo-target-kl-early-stops', [
      ...targetKLEarlyStops,
    ])
    context.recordTelemetry?.(
      executor,
      'experimental-ppo-transitions',
      transitionCount
    )
  })
  return {
    ...agent,
    completeStep(transition) {
      transitionCount++
      agent.completeStep(transition)
    },
  }
}

export default createStepAgent
