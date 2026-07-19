import {
  LEARNER_UPDATE_METRIC,
  PPO_LEARNER_SUMMARY_TELEMETRY,
  PPO_LEARNER_SUMMARY_VERSION,
  PPO_TARGET_KL_EARLY_STOP_METRIC,
  type PPOLearnerSummary,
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
import type {
  ExperimentalInitialStateSummary,
  ExperimentalPPOAgentOptions,
} from './types.js'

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
  const initialSummary: ExperimentalInitialStateSummary = {
    optimizerSlots: initialState?.optimizer.slots.length ?? 0,
    optimizerUpdateStep: initialState?.optimizer.updateStep ?? 0,
    observationSamples: initialState?.observationMoments?.count ?? 0,
    rewardSamples: initialState?.rewardReturnMoments?.count ?? 0,
  }
  context.recordTelemetry?.(
    executor,
    'experimental-ppo-initial-state',
    initialSummary
  )
  const startedAt = performance.now()
  let updateCount = 0
  let sampleCount = 0
  let updatedParameterCount = 0
  let firstOptimizerUpdateStep = 0
  let lastOptimizerUpdateStep = 0
  let totalLoss = 0
  let policyLoss = 0
  let valueLoss = 0
  let entropy = 0
  let approximateKL = 0
  let clipFraction = 0
  let explainedVariance = 0
  let targetKLEarlyStopCount = 0
  let zeroGradientUpdates = 0
  let zeroDisplacementUpdates = 0
  let transitionCount = 0
  const agentRng = context.rng.derive('experimental-ppo-agent')
  const agent = createPPOStepAgent(
    executor,
    options.config,
    agentRng.gen,
    {
      onUpdate(update) {
        updateCount++
        sampleCount += update.samples
        updatedParameterCount += update.optimizer.updatedParameterCount
        if (firstOptimizerUpdateStep === 0) {
          firstOptimizerUpdateStep = update.optimizer.updateStep
        }
        lastOptimizerUpdateStep = update.optimizer.updateStep
        if (update.optimizer.gradientNorm === 0) zeroGradientUpdates++
        if (update.optimizer.updatedParameterCount === 0) {
          zeroDisplacementUpdates++
        }
        const representedSamples = update.samples
        totalLoss += (update.loss?.total ?? 0) * representedSamples
        policyLoss += (update.loss?.policy ?? 0) * representedSamples
        valueLoss += (update.loss?.value ?? 0) * representedSamples
        entropy += (update.loss?.entropy ?? 0) * representedSamples
        approximateKL += (update.ppo?.approximateKL ?? 0) * representedSamples
        clipFraction += (update.ppo?.clipFraction ?? 0) * representedSamples
        explainedVariance +=
          (update.ppo?.explainedVariance ?? 0) * representedSamples
        if (context.stats?.wants(LEARNER_UPDATE_METRIC) === true) {
          context.stats.record(LEARNER_UPDATE_METRIC, update)
        }
      },
      onTargetKLEarlyStop(metrics) {
        targetKLEarlyStopCount++
        if (context.stats?.wants(PPO_TARGET_KL_EARLY_STOP_METRIC) === true) {
          context.stats.record(PPO_TARGET_KL_EARLY_STOP_METRIC, metrics)
        }
      },
    },
    initialState
  )

  const inheritance = resolveLearningInheritance(options.inheritance)
  context.scheduleEvaluationFinalizer?.(executor, () => {
    agent.finalize()
    const state = captureExperimentalPPOState(
      agent.toJSON(),
      options.experimentalState
    )
    owner.stageExperimentalPPOState(sourceParameters, state)
    if (inheritance === 'lamarckian' && (updateCount > 0 || state != null)) {
      context.scheduleWriteback?.(executor)
    }
    context.recordTelemetry?.(
      executor,
      'experimental-ppo-state',
      summarizeExperimentalPPOState(state, options.experimentalState)
    )
    const inverseSamples = sampleCount === 0 ? 0 : 1 / sampleCount
    const summary: PPOLearnerSummary = {
      version: PPO_LEARNER_SUMMARY_VERSION,
      learner: 'ppo',
      updatesEnabled: options.config.updatesEnabled !== false,
      updates: updateCount,
      samples: sampleCount,
      updatedParameterCount,
      firstOptimizerUpdateStep,
      lastOptimizerUpdateStep,
      meanTotalLoss: totalLoss * inverseSamples,
      meanPolicyLoss: policyLoss * inverseSamples,
      meanValueLoss: valueLoss * inverseSamples,
      meanEntropy: entropy * inverseSamples,
      meanApproximateKL: approximateKL * inverseSamples,
      meanClipFraction: clipFraction * inverseSamples,
      meanExplainedVariance: explainedVariance * inverseSamples,
      targetKLEarlyStopCount,
      elapsedMs: performance.now() - startedAt,
      retainedUpdateDetails: 0,
      zeroGradientUpdates,
      zeroDisplacementUpdates,
    }
    context.recordTelemetry?.(executor, PPO_LEARNER_SUMMARY_TELEMETRY, summary)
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
