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
  let rolloutCount = 0
  let maxConcurrentStreams = 0
  let trajectoriesCollected = 0
  let acceptedMinibatches = 0
  let rejectedMinibatches = 0
  let transitionsCollected = 0
  let actionCounts: number[] = []
  let rewardSum = 0
  let rewardSquaredSum = 0
  let rawAdvantageSum = 0
  let rawAdvantageSquaredSum = 0
  let normalizedAdvantageSum = 0
  let normalizedAdvantageSquaredSum = 0
  let oldValueSum = 0
  let nextValueSum = 0
  let returnTargetSum = 0
  let currentValueSum = 0
  let importanceEpochs = 0
  let effectiveSampleSizeSum = 0
  let minimumEffectiveSampleSize = Number.POSITIVE_INFINITY
  let uniqueSelectedSum = 0
  let maximumImportanceWeight = 0
  let importanceWeightSum = 0
  const importanceStrata = new Map<
    string,
    { population: number; selectedDraws: number; uniqueSelected: number }
  >()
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
      currentValueSum +=
        (update.ppo?.meanCurrentValue ?? 0) * representedSamples
      if (context.telemetry?.wants(LEARNER_UPDATE_METRIC) === true) {
        context.telemetry.record(LEARNER_UPDATE_METRIC, update)
      }
    },
    onTargetKLEarlyStop(metrics) {
      targetKLEarlyStopCount++
      rejectedMinibatches++
      if (context.telemetry?.wants(PPO_TARGET_KL_EARLY_STOP_METRIC) === true) {
        context.telemetry.record(PPO_TARGET_KL_EARLY_STOP_METRIC, metrics)
      }
    },
    onMinibatchAccepted() {
      acceptedMinibatches++
    },
    onRollout(metrics) {
      rolloutCount++
      maxConcurrentStreams = Math.max(maxConcurrentStreams, metrics.streamCount)
      trajectoriesCollected += metrics.trajectoryLengths.length
      transitionsCollected += metrics.transitions
      if (actionCounts.length === 0) {
        actionCounts = new Array<number>(metrics.actionCounts.length).fill(0)
      }
      for (let index = 0; index < metrics.actionCounts.length; index++) {
        actionCounts[index] =
          (actionCounts[index] ?? 0) + (metrics.actionCounts[index] ?? 0)
      }
      rewardSum += metrics.rewards.sum
      rewardSquaredSum += metrics.rewards.squaredSum
      rawAdvantageSum += metrics.rawAdvantages.sum
      rawAdvantageSquaredSum += metrics.rawAdvantages.squaredSum
      normalizedAdvantageSum += metrics.normalizedAdvantages.sum
      normalizedAdvantageSquaredSum += metrics.normalizedAdvantages.squaredSum
      oldValueSum += metrics.oldValues.mean * metrics.transitions
      nextValueSum += metrics.nextValues.mean * metrics.transitions
      returnTargetSum += metrics.returnTargets.mean * metrics.transitions
    },
    onImportanceSampling(metrics) {
      importanceEpochs++
      effectiveSampleSizeSum += metrics.effectiveSampleSize
      minimumEffectiveSampleSize = Math.min(
        minimumEffectiveSampleSize,
        metrics.effectiveSampleSize
      )
      uniqueSelectedSum += metrics.uniqueSelected
      maximumImportanceWeight = Math.max(
        maximumImportanceWeight,
        metrics.maximumImportanceWeight
      )
      importanceWeightSum += metrics.meanImportanceWeight
      for (const stratum of metrics.strata) {
        const aggregate = importanceStrata.get(stratum.key) ?? {
          population: 0,
          selectedDraws: 0,
          uniqueSelected: 0,
        }
        aggregate.population += stratum.population
        aggregate.selectedDraws += stratum.selectedDraws
        aggregate.uniqueSelected += stratum.uniqueSelected
        importanceStrata.set(stratum.key, aggregate)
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
    const inverseTransitions =
      transitionsCollected === 0 ? 0 : 1 / transitionsCollected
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
      rollouts: rolloutCount,
      maxConcurrentStreams,
      trajectoriesCollected,
      acceptedMinibatches,
      rejectedMinibatches,
      transitionsCollected,
      actionCounts,
      meanReward: rewardSum * inverseTransitions,
      rewardStandardDeviation: pooledStandardDeviation(
        rewardSum,
        rewardSquaredSum,
        transitionsCollected
      ),
      meanRawAdvantage: rawAdvantageSum * inverseTransitions,
      rawAdvantageStandardDeviation: pooledStandardDeviation(
        rawAdvantageSum,
        rawAdvantageSquaredSum,
        transitionsCollected
      ),
      meanNormalizedAdvantage: normalizedAdvantageSum * inverseTransitions,
      normalizedAdvantageStandardDeviation: pooledStandardDeviation(
        normalizedAdvantageSum,
        normalizedAdvantageSquaredSum,
        transitionsCollected
      ),
      meanOldValue: oldValueSum * inverseTransitions,
      meanNextValue: nextValueSum * inverseTransitions,
      meanReturnTarget: returnTargetSum * inverseTransitions,
      meanCurrentValue: currentValueSum * inverseSamples,
      ...(importanceEpochs === 0
        ? {}
        : {
            importanceSampling: {
              epochs: importanceEpochs,
              meanEffectiveSampleSize:
                effectiveSampleSizeSum / importanceEpochs,
              minimumEffectiveSampleSize,
              meanUniqueSelected: uniqueSelectedSum / importanceEpochs,
              maximumImportanceWeight,
              meanImportanceWeight: importanceWeightSum / importanceEpochs,
              strata: Array.from(importanceStrata, ([key, aggregate]) => ({
                key,
                ...aggregate,
              })),
            },
          }),
    }
    context.recordTelemetry?.(executor, PPO_LEARNER_SUMMARY_TELEMETRY, summary)
  })
  return agent
}

export default createStepAgent

function pooledStandardDeviation(
  sum: number,
  squaredSum: number,
  count: number
): number {
  if (count <= 1) return 0
  const variance = Math.max(0, squaredSum / count - (sum / count) ** 2)
  return Math.sqrt(variance)
}
