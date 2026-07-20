import type { TrainableExecutor } from '@neat-evolution/executor'
import { explainedVariance } from '@neat-evolution/ml-core/metric'
import { mean, standardDeviation } from '@neat-evolution/ml-core/statistics'
import {
  createOptimizer,
  type OptimizerState,
  type OptimizerUpdateMetrics,
  restoreOptimizer,
} from '@neat-evolution/optimizer'
import type { ActorCriticTransition } from '../../actor-critic/types.js'
import { validateDiscretePolicyOutput } from '../../policy/DiscretePolicy.js'
import {
  computePPOSample,
  type PPOLossTerms,
} from '../../policy-gradient/computePPOSample.js'
import { scalarScheduleValueAt } from '../../schedule/ScalarSchedule.js'
import {
  computeStreamGeneralizedAdvantages,
  normalizeValues,
} from '../../trajectory/computeAdvantages.js'
import { createStratifiedImportanceSchedule } from './StratifiedImportanceSampler.js'
import type {
  NormalizedPPOConfig,
  PPODiagnosticAccumulatorState,
  PPOStepAgentCallbacks,
  PPOStepAgentConfig,
} from './types.js'

interface PendingDiagnostics extends PPODiagnosticAccumulatorState {
  startedAt: number
}

export interface PPOTrainerState {
  optimizer: OptimizerState
  targetKLEarlyStopCount: number
  pendingDiagnostics?: PPODiagnosticAccumulatorState
}

export interface PPOTrainerInitialState {
  optimizer: OptimizerState
  targetKLEarlyStopCount: number
  pendingDiagnostics?: PPODiagnosticAccumulatorState
}

export interface PPOTrainer {
  trainBatch(transitions: readonly ActorCriticTransition[]): void
  trainTrajectories(
    trajectories: readonly (readonly ActorCriticTransition[])[]
  ): void
  flush(): void
  toJSON(): PPOTrainerState
}

export function createPPOTrainer(
  trainable: TrainableExecutor,
  sourceConfig: PPOStepAgentConfig,
  config: NormalizedPPOConfig,
  random: () => number,
  callbacks: PPOStepAgentCallbacks,
  initialState?: PPOTrainerInitialState
): PPOTrainer {
  const optimizer =
    initialState == null
      ? createOptimizer(sourceConfig.optimizer)
      : restoreOptimizer(initialState.optimizer)
  let appliedUpdateStep = initialState?.optimizer.updateStep ?? 0
  let targetKLEarlyStopCount = initialState?.targetKLEarlyStopCount ?? 0
  let pendingDiagnostics: PendingDiagnostics | undefined =
    initialState?.pendingDiagnostics == null
      ? undefined
      : {
          ...structuredClone(initialState.pendingDiagnostics),
          startedAt: performance.now(),
        }
  const trainProbabilities = new Float64Array(config.policyOutputCount)
  const trainLogProbabilities = new Float64Array(config.policyOutputCount)
  const trainPolicyErrors = new Float64Array(config.policyOutputCount)
  const trainErrors = new Float64Array(config.totalOutputCount)

  const emitUpdate = (optimizerMetrics: OptimizerUpdateMetrics): void => {
    const pending = pendingDiagnostics
    if (pending == null || pending.samples <= 0) {
      throw new Error('PPO optimizer update is missing represented diagnostics')
    }
    const inverseSamples = 1 / pending.samples
    const elapsedSeconds = Math.max(
      (performance.now() - pending.startedAt) / 1000,
      Number.EPSILON
    )
    callbacks.onUpdate?.({
      version: 1,
      learner: 'ppo',
      samples: pending.samples,
      loss: {
        total: pending.loss.total * inverseSamples,
        policy: pending.loss.policy * inverseSamples,
        value: pending.loss.value * inverseSamples,
        entropy: pending.loss.entropy * inverseSamples,
      },
      ppo: {
        approximateKL: pending.approximateKL * inverseSamples,
        clipFraction: pending.clipFraction * inverseSamples,
        explainedVariance: pending.explainedVariance * inverseSamples,
        clipRange: pending.clipRange,
        ...(pending.valueClipRange == null
          ? {}
          : { valueClipRange: pending.valueClipRange }),
        ...(config.targetKL == null ? {} : { targetKL: config.targetKL }),
        targetKLEarlyStopCount,
        epoch: pending.epoch,
        samplesPerSecond: pending.samples / elapsedSeconds,
        meanCurrentValue: pending.currentValueSum * inverseSamples,
        meanReturnTarget: pending.returnTargetSum * inverseSamples,
      },
      optimizer: optimizerMetrics,
    })
    appliedUpdateStep = optimizerMetrics.updateStep
    pendingDiagnostics = undefined
  }

  function accumulateDiagnostics(next: PendingDiagnostics): void {
    if (pendingDiagnostics == null) {
      pendingDiagnostics = next
      return
    }
    pendingDiagnostics.samples += next.samples
    addLoss(pendingDiagnostics.loss, next.loss)
    pendingDiagnostics.approximateKL += next.approximateKL
    pendingDiagnostics.clipFraction += next.clipFraction
    pendingDiagnostics.explainedVariance += next.explainedVariance
    pendingDiagnostics.clipRange = next.clipRange
    if (next.valueClipRange == null) {
      delete pendingDiagnostics.valueClipRange
    } else {
      pendingDiagnostics.valueClipRange = next.valueClipRange
    }
    pendingDiagnostics.epoch = next.epoch
    pendingDiagnostics.currentValueSum += next.currentValueSum
    pendingDiagnostics.returnTargetSum += next.returnTargetSum
  }

  function trainTrajectories(
    trajectories: readonly (readonly ActorCriticTransition[])[]
  ): void {
    if (trajectories.length === 0) return
    if (trajectories.some((trajectory) => trajectory.length === 0)) {
      throw new Error('PPO trajectories must not be empty')
    }
    const transitions = trajectories.flat()
    const rawAdvantages = computeStreamGeneralizedAdvantages(trajectories, {
      discountFactor: config.discountFactor,
      lambda: config.gaeLambda,
    })
    const advantages = config.normalizeAdvantages
      ? normalizeValues(rawAdvantages)
      : rawAdvantages
    const returnTargets = new Float64Array(transitions.length)
    const oldValues = new Float64Array(transitions.length)
    for (let index = 0; index < transitions.length; index++) {
      const transition = requiredTransition(transitions, index)
      returnTargets[index] =
        (rawAdvantages[index] as number) + transition.valueEstimate
      oldValues[index] = transition.valueEstimate
    }
    const explainedVarianceValue = explainedVariance(oldValues, returnTargets)
    callbacks.onRollout?.({
      version: 1,
      streamCount: trajectories.length,
      trajectoryLengths: trajectories.map((trajectory) => trajectory.length),
      transitions: transitions.length,
      actionCounts: countActions(transitions, config.policyOutputCount),
      rewards: summarizeValues(
        Float64Array.from(transitions, ({ reward }) => reward)
      ),
      rawAdvantages: summarizeValues(rawAdvantages),
      normalizedAdvantages: summarizeValues(advantages),
      oldValues: summarizeValues(oldValues),
      nextValues: summarizeValues(
        Float64Array.from(
          transitions,
          ({ nextValueEstimate }) => nextValueEstimate
        )
      ),
      returnTargets: summarizeValues(returnTargets),
    })
    callbacks.onRolloutAnalysis?.({
      version: 1,
      samples: createRolloutAnalysis(
        trajectories,
        rawAdvantages,
        advantages,
        returnTargets
      ),
    })
    if (!config.updatesEnabled) return
    const uniformIndices = new Uint32Array(transitions.length)
    for (let index = 0; index < uniformIndices.length; index++) {
      uniformIndices[index] = index
    }
    const importanceLabels =
      config.importanceSampling == null
        ? undefined
        : transitions.map((transition) => {
            if (callbacks.sampleStratum != null) {
              return callbacks.sampleStratum(transition.info)
            }
            return readStratumFromPath(
              transition.info,
              config.importanceSampling?.stratumPath,
              config.importanceSampling?.fallbackStratum
            )
          })

    let stopRemainingEpochs = false
    for (let epoch = 0; epoch < config.epochs; epoch++) {
      const importanceSchedule =
        config.importanceSampling == null || importanceLabels == null
          ? undefined
          : createStratifiedImportanceSchedule(
              importanceLabels,
              config.importanceSampling,
              epoch,
              random
            )
      if (importanceSchedule == null) shuffleIndices(uniformIndices, random)
      else callbacks.onImportanceSampling?.(importanceSchedule.metrics)
      const indices = importanceSchedule?.indices ?? uniformIndices
      const importanceWeights = importanceSchedule?.weights
      let minibatch = 0
      for (
        let start = 0;
        start < indices.length;
        start += config.minibatchSize
      ) {
        const end = Math.min(start + config.minibatchSize, indices.length)
        const sampleCount = end - start
        const inverseBatchSize = 1 / sampleCount
        const clipRange = scalarScheduleValueAt(
          config.clipRange,
          appliedUpdateStep
        )
        const valueClipRange =
          config.valueClipRange == null
            ? undefined
            : scalarScheduleValueAt(config.valueClipRange, appliedUpdateStep)
        const batchLoss: PPOLossTerms = {
          total: 0,
          policy: 0,
          value: 0,
          entropy: 0,
        }
        let batchApproximateKL = 0
        let batchClipFraction = 0
        let batchCurrentValueSum = 0
        let batchReturnTargetSum = 0

        for (let position = start; position < end; position++) {
          const index = indices[position] as number
          const importanceWeight = importanceWeights?.[position] ?? 1
          const transition = requiredTransition(transitions, index)
          const softmaxContext =
            trainable.forwardWithSoftmaxContext == null ||
            trainable.accumulateBackwardFromSoftmaxLogits == null
              ? undefined
              : trainable.forwardWithSoftmaxContext(transition.state)
          const currentOutput =
            softmaxContext?.output ?? trainable.forward(transition.state)
          validateDiscretePolicyOutput(
            currentOutput,
            config.policy,
            'PPO training output'
          )
          trainProbabilities.set(
            currentOutput.subarray(0, config.policyOutputCount)
          )
          if (softmaxContext != null) {
            trainLogProbabilities.set(
              softmaxContext.logProbabilities.subarray(
                0,
                config.policyOutputCount
              )
            )
          }
          const currentValueEstimate = currentOutput[
            config.policyOutputCount
          ] as number
          const sample = computePPOSample({
            action: transition.action,
            currentProbabilities: trainProbabilities,
            ...(softmaxContext == null
              ? {}
              : {
                  currentLogProbabilities: trainLogProbabilities,
                  gradientSpace: 'softmax-logit' as const,
                }),
            oldActionLogProbability: transition.actionLogProbability,
            advantage: advantages[index] as number,
            currentValueEstimate,
            oldValueEstimate: transition.valueEstimate,
            returnTarget: returnTargets[index] as number,
            clipRange,
            entropyCoefficient: config.entropyCoefficient,
            valueLossCoefficient: config.valueLossCoefficient,
            factorSizes: config.factorSizes,
            errors: trainPolicyErrors,
            ...(valueClipRange == null ? {} : { valueClipRange }),
          })
          trainErrors.fill(0)
          for (
            let outputIndex = 0;
            outputIndex < config.policyOutputCount;
            outputIndex++
          ) {
            trainErrors[outputIndex] =
              (sample.errors[outputIndex] as number) *
              importanceWeight *
              inverseBatchSize
          }
          trainErrors[config.policyOutputCount] =
            sample.valueError * importanceWeight * inverseBatchSize
          if (softmaxContext == null) {
            trainable.accumulateBackward(trainErrors)
          } else {
            trainable.accumulateBackwardFromSoftmaxLogits?.(trainErrors)
          }
          addScaledLoss(batchLoss, sample.loss, importanceWeight)
          batchApproximateKL += sample.approximateKL * importanceWeight
          batchClipFraction += sample.clipFraction * importanceWeight
          batchCurrentValueSum += currentValueEstimate * importanceWeight
          batchReturnTargetSum +=
            (returnTargets[index] as number) * importanceWeight
        }

        const meanApproximateKL = batchApproximateKL / sampleCount
        if (config.targetKL != null && meanApproximateKL > config.targetKL) {
          trainable.zeroGradients()
          targetKLEarlyStopCount++
          callbacks.onTargetKLEarlyStop?.({
            version: 1,
            learner: 'ppo',
            samples: sampleCount,
            approximateKL: meanApproximateKL,
            targetKL: config.targetKL,
            epoch,
            minibatch,
          })
          stopRemainingEpochs = true
          break
        }

        accumulateDiagnostics({
          samples: sampleCount,
          loss: batchLoss,
          approximateKL: batchApproximateKL,
          clipFraction: batchClipFraction,
          explainedVariance: explainedVarianceValue * sampleCount,
          clipRange,
          ...(valueClipRange == null ? {} : { valueClipRange }),
          epoch,
          currentValueSum: batchCurrentValueSum,
          returnTargetSum: batchReturnTargetSum,
          startedAt: performance.now(),
        })
        callbacks.onMinibatchAccepted?.(sampleCount)
        const optimizerMetrics = optimizer.update(trainable, {
          weight: sourceConfig.optimizer.reduction === 'mean' ? sampleCount : 1,
        })
        if (optimizerMetrics != null) emitUpdate(optimizerMetrics)
        minibatch++
      }
      if (stopRemainingEpochs) break
    }
  }

  return {
    trainBatch(transitions) {
      if (transitions.length > 0) trainTrajectories([transitions])
    },
    trainTrajectories,
    flush() {
      const optimizerMetrics = optimizer.flush(trainable)
      if (optimizerMetrics != null) emitUpdate(optimizerMetrics)
    },
    toJSON() {
      return {
        optimizer: optimizer.toJSON(),
        targetKLEarlyStopCount,
        ...(pendingDiagnostics == null
          ? {}
          : {
              pendingDiagnostics: serializeDiagnostics(pendingDiagnostics),
            }),
      }
    },
  }
}

function readStratumFromPath(
  info: unknown,
  path: readonly string[] | undefined,
  fallback: string | undefined
): string {
  if (fallback == null) {
    throw new Error('PPO importance sampling is missing its fallback stratum')
  }
  if (path == null) {
    throw new Error(
      'PPO importance sampling requires sampleStratum or stratumPath'
    )
  }
  let value: unknown = info
  for (const segment of path) {
    if (value == null || typeof value !== 'object') return fallback
    value = (value as Record<string, unknown>)[segment]
  }
  return typeof value === 'string' ? value : fallback
}

function createRolloutAnalysis(
  trajectories: readonly (readonly ActorCriticTransition[])[],
  rawAdvantages: Float64Array,
  normalizedAdvantages: Float64Array,
  returnTargets: Float64Array
): import('./types.js').PPORolloutAnalysisSample[] {
  const samples: import('./types.js').PPORolloutAnalysisSample[] = []
  let flatIndex = 0
  for (
    let trajectoryIndex = 0;
    trajectoryIndex < trajectories.length;
    trajectoryIndex++
  ) {
    const trajectory = trajectories[trajectoryIndex]
    if (trajectory == null) continue
    for (
      let trajectoryStep = 0;
      trajectoryStep < trajectory.length;
      trajectoryStep++
    ) {
      const transition = requiredTransition(trajectory, trajectoryStep)
      samples.push({
        trajectoryIndex,
        trajectoryStep,
        info: transition.info,
        action: Float64Array.from(transition.action),
        actionProbabilities: Float64Array.from(transition.actionProbabilities),
        reward: transition.reward,
        terminated: transition.terminated,
        truncated: transition.truncated,
        rawAdvantage: rawAdvantages[flatIndex] as number,
        normalizedAdvantage: normalizedAdvantages[flatIndex] as number,
        returnTarget: returnTargets[flatIndex] as number,
        oldValue: transition.valueEstimate,
        nextValue: transition.nextValueEstimate,
        policyEntropy: categoricalEntropy(transition.actionProbabilities),
      })
      flatIndex++
    }
  }
  return samples
}

function categoricalEntropy(probabilities: Float64Array): number {
  let entropy = 0
  for (const probability of probabilities) {
    if (probability > 0) entropy -= probability * Math.log(probability)
  }
  return entropy
}

function serializeDiagnostics(
  pending: PendingDiagnostics
): PPODiagnosticAccumulatorState {
  return {
    samples: pending.samples,
    loss: structuredClone(pending.loss),
    approximateKL: pending.approximateKL,
    clipFraction: pending.clipFraction,
    explainedVariance: pending.explainedVariance,
    clipRange: pending.clipRange,
    ...(pending.valueClipRange == null
      ? {}
      : { valueClipRange: pending.valueClipRange }),
    epoch: pending.epoch,
    currentValueSum: pending.currentValueSum,
    returnTargetSum: pending.returnTargetSum,
  }
}

function summarizeValues(values: Float64Array) {
  let sum = 0
  let squaredSum = 0
  for (const value of values) {
    sum += value
    squaredSum += value * value
  }
  return {
    mean: values.length === 0 ? 0 : mean(values),
    standardDeviation: values.length <= 1 ? 0 : standardDeviation(values),
    sum,
    squaredSum,
  }
}

function countActions(
  transitions: readonly ActorCriticTransition[],
  policyOutputCount: number
): number[] {
  const counts = new Array<number>(policyOutputCount).fill(0)
  for (const transition of transitions) {
    for (let index = 0; index < policyOutputCount; index++) {
      if (transition.action[index] === 1)
        counts[index] = (counts[index] ?? 0) + 1
    }
  }
  return counts
}

function requiredTransition(
  transitions: readonly ActorCriticTransition[],
  index: number
): ActorCriticTransition {
  const transition = transitions[index]
  if (transition == null) {
    throw new Error(`Missing transition at index ${index}`)
  }
  return transition
}

function shuffleIndices(indices: Uint32Array, rng: () => number): void {
  for (let index = indices.length - 1; index > 0; index--) {
    const otherIndex = Math.floor(rng() * (index + 1))
    const value = indices[index] as number
    indices[index] = indices[otherIndex] as number
    indices[otherIndex] = value
  }
}

function addLoss(target: PPOLossTerms, source: PPOLossTerms): void {
  target.total += source.total
  target.policy += source.policy
  target.value += source.value
  target.entropy += source.entropy
}

function addScaledLoss(
  target: PPOLossTerms,
  source: PPOLossTerms,
  scale: number
): void {
  target.total += source.total * scale
  target.policy += source.policy * scale
  target.value += source.value * scale
  target.entropy += source.entropy * scale
}
