import {
  LEARNER_UPDATE_METRIC,
  type LearningInheritance,
  PPO_LEARNER_SUMMARY_TELEMETRY,
  PPO_LEARNER_SUMMARY_VERSION,
  PPO_TARGET_KL_EARLY_STOP_METRIC,
  type PPOLearnerSummary,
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
  const inheritance = resolveLearningInheritance(options.inheritance)

  const agentRng = context.rng.derive('ppo-agent')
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
  const agent = createPPOStepAgent(executor, config, agentRng.gen, {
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
      if (context.telemetry?.wants(LEARNER_UPDATE_METRIC) === true) {
        context.telemetry.record(LEARNER_UPDATE_METRIC, update)
      }
    },
    onTargetKLEarlyStop(metrics) {
      targetKLEarlyStopCount++
      if (context.telemetry?.wants(PPO_TARGET_KL_EARLY_STOP_METRIC) === true) {
        context.telemetry.record(PPO_TARGET_KL_EARLY_STOP_METRIC, metrics)
      }
    },
  })
  context.scheduleEvaluationFinalizer?.(executor, () => {
    agent.finalize()
    if (
      inheritance === 'lamarckian' &&
      updateCount > 0 &&
      (executor.hasParameterChanges?.() ?? true)
    ) {
      context.scheduleWriteback?.(executor)
    }
    const inverseSamples = sampleCount === 0 ? 0 : 1 / sampleCount
    const summary: PPOLearnerSummary = {
      version: PPO_LEARNER_SUMMARY_VERSION,
      learner: 'ppo',
      updatesEnabled: config.updatesEnabled !== false,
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
  })
  return agent
}

export default createStepAgent
