import type { LearnerUpdateMetrics } from '@neat-evolution/evaluation-runtime'
import type { Outputs, TrainableExecutor } from '@neat-evolution/executor'
import {
  createOptimizer,
  type OptimizerConfig,
  type OptimizerUpdateMetrics,
} from '@neat-evolution/optimizer'
import type { StepAgent } from '../../core/StepAgent.js'
import type {
  StepEpisodeInfo,
  StepEpisodeResult,
  StepOutcome,
} from '../../core/StepTypes.js'
import {
  extractGroupedCategoricalValues,
  extractLeadingValues,
  groupedActionOutputCount,
  resolveGroupedActionFactorSizes,
  sampleGroupedCategoricalAction,
} from '../action-space/groupedCategorical.js'
import { computeActionLogProbability } from '../policy-gradient/actionLogProbabilities.js'
import { computePPOPolicyGradient } from '../policy-gradient/computePPOPolicyGradient.js'
import {
  computeGeneralizedAdvantages,
  normalizeValues,
} from '../trajectory/computeAdvantages.js'
import {
  TrajectoryBatchCollector,
  type TrajectoryBatchCollectorConfig,
} from '../trajectory/TrajectoryBatchCollector.js'
import type { ActorCriticOpenStep, ActorCriticTransition } from './types.js'

export interface PPOStepAgentConfig {
  optimizer: OptimizerConfig
  actionCount: number
  actionFactorSizes?: readonly number[]
  multiDiscrete?: boolean
  discountFactor: number
  clipEpsilon: number
  entropyCoefficient: number
  valueLossCoefficient?: number
  gaeLambda?: number
  normalizeAdvantages?: boolean
  minibatchSize: number
  epochs: number
  trajectoryConfig: TrajectoryBatchCollectorConfig
}

/** Release a pooled output back to the executor's pool if applicable. */
function releaseOutput(output: Outputs): void {
  if (
    output instanceof Float64Array &&
    'release' in output &&
    typeof (output as unknown as { release: () => void }).release === 'function'
  ) {
    ;(output as unknown as { release: () => void }).release()
  }
}

function sampleAction(
  probabilities: Float64Array,
  rng: () => number
): Float64Array {
  const action = new Float64Array(probabilities.length)
  const threshold = rng()
  let cumulative = 0
  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i] as number
    if (threshold < cumulative) {
      action[i] = 1
      return action
    }
  }
  action[probabilities.length - 1] = 1
  return action
}

function shuffleIndices(length: number, rng: () => number): number[] {
  const indices = Array.from({ length }, (_, index) => index)
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const a = indices[i]
    const b = indices[j]
    if (a === undefined || b === undefined) {
      continue
    }
    indices[i] = b
    indices[j] = a
  }
  return indices
}

export function createPPOStepAgent(
  trainable: TrainableExecutor,
  config: PPOStepAgentConfig,
  rng: () => number,
  onUpdate?: (metrics: LearnerUpdateMetrics) => void
): StepAgent {
  validateConfig(config)
  const optimizer = createOptimizer(config.optimizer)
  const multiDiscrete = config.multiDiscrete ?? false
  const factorSizes = multiDiscrete
    ? resolveGroupedActionFactorSizes(
        config.actionCount,
        config.actionFactorSizes
      )
    : undefined
  const collector = new TrajectoryBatchCollector<ActorCriticTransition>(
    config.trajectoryConfig
  )
  let openStep: ActorCriticOpenStep | null = null

  const probCount = multiDiscrete
    ? groupedActionOutputCount(config.actionCount, factorSizes)
    : config.actionCount
  const valueIndex = multiDiscrete ? probCount : config.actionCount
  const outputCount = multiDiscrete ? probCount + 1 : config.actionCount + 1

  // Placeholder for rawOutput in transitions — PPO's trainBatch re-forwards
  // transition.state and never reads rawOutput, so we avoid allocating a copy.
  const actRawOutputPlaceholder = new Float64Array(outputCount)

  // Pre-allocated buffers keep the trainBatch inner loop allocation-free.
  const trainProbabilities = new Float64Array(probCount)
  const trainPolicyErrors = new Float64Array(probCount)
  const trainErrors = new Float64Array(outputCount)
  let pendingOptimizerSamples = 0

  const emitUpdate = (metrics: OptimizerUpdateMetrics): void => {
    onUpdate?.({
      version: 1,
      learner: 'ppo',
      samples: pendingOptimizerSamples,
      optimizer: metrics,
    })
    pendingOptimizerSamples = 0
  }

  function computeValueEstimate(output: Float64Array): number {
    return output[valueIndex] as number
  }

  function trainBatch(transitions: readonly ActorCriticTransition[]): void {
    if (transitions.length === 0) {
      return
    }

    const rawAdvantages = computeGeneralizedAdvantages(transitions, {
      discountFactor: config.discountFactor,
      lambda: config.gaeLambda ?? 0.95,
    })
    const advantages =
      config.normalizeAdvantages === false
        ? rawAdvantages
        : normalizeValues(rawAdvantages)

    const returnTargets = new Float64Array(transitions.length)
    for (let i = 0; i < transitions.length; i++) {
      const transition = transitions[i]
      if (transition === undefined) {
        throw new Error(`Missing transition at index ${i}`)
      }
      // Critic targets are returns derived from raw GAE. Advantage
      // normalization stabilizes the policy update only.
      returnTargets[i] = (rawAdvantages[i] as number) + transition.valueEstimate
    }

    for (let epoch = 0; epoch < config.epochs; epoch++) {
      const indices = shuffleIndices(transitions.length, rng)
      for (
        let start = 0;
        start < indices.length;
        start += config.minibatchSize
      ) {
        const batchIndices = indices.slice(start, start + config.minibatchSize)
        const inverseBatchSize = 1 / batchIndices.length
        for (const index of batchIndices) {
          const transition = transitions[index]
          if (transition === undefined) {
            throw new Error(`Missing transition at index ${index}`)
          }

          // Read forward output and release the pooled array after extracting values
          const currentOutput = trainable.forward(transition.state)

          // Copy probabilities and value into reusable buffers, then release
          for (let i = 0; i < probCount; i++) {
            trainProbabilities[i] = currentOutput[i] as number
          }
          const currentValueEstimate = computeValueEstimate(currentOutput)
          releaseOutput(currentOutput)

          const advantage = advantages[index] as number
          const policyGradient = computePPOPolicyGradient({
            action: transition.action,
            currentProbabilities: trainProbabilities,
            oldActionLogProbability: transition.actionLogProbability,
            advantage,
            clipEpsilon: config.clipEpsilon,
            errors: trainPolicyErrors,
            ...(factorSizes === undefined ? {} : { factorSizes }),
          })

          // Zero the reusable errors buffer
          trainErrors.fill(0)
          trainErrors.set(policyGradient.errors)

          if (config.entropyCoefficient !== 0) {
            for (let i = 0; i < probCount; i++) {
              trainErrors[i] =
                (trainErrors[i] as number) +
                config.entropyCoefficient *
                  (Math.log(Math.max(trainProbabilities[i] as number, 1e-10)) +
                    1)
            }
          }

          trainErrors[valueIndex] =
            (currentValueEstimate - (returnTargets[index] as number)) *
            (config.valueLossCoefficient ?? 0.5)

          for (let i = 0; i < trainErrors.length; i++) {
            trainErrors[i] = (trainErrors[i] as number) * inverseBatchSize
          }
          trainable.accumulateBackward(trainErrors)
        }
        pendingOptimizerSamples += batchIndices.length
        const optimizerMetrics = optimizer.update(trainable)
        if (optimizerMetrics != null) emitUpdate(optimizerMetrics)
      }
    }
  }

  return {
    act(observation: Float64Array): Float64Array {
      if (openStep !== null) {
        throw new Error(
          'completeStep() must be called before act() opens another step'
        )
      }

      // Read values from pooled forward output and release — PPO's trainBatch
      // re-forwards transition.state, so rawOutput is never read during training.
      const fwdOutput = trainable.forward(observation)
      const actionProbabilities = multiDiscrete
        ? extractGroupedCategoricalValues(
            fwdOutput,
            factorSizes as number[],
            'PPO step agent'
          )
        : extractLeadingValues(fwdOutput, config.actionCount, 'PPO step agent')
      const actValueEstimate = computeValueEstimate(fwdOutput)
      releaseOutput(fwdOutput)

      const action = multiDiscrete
        ? sampleGroupedCategoricalAction(
            actionProbabilities,
            factorSizes as number[],
            rng
          )
        : sampleAction(actionProbabilities, rng)

      openStep = {
        state: Float64Array.from(observation),
        rawOutput: actRawOutputPlaceholder,
        action,
        actionProbabilities,
        valueEstimate: actValueEstimate,
        actionLogProbability: computeActionLogProbability(
          action,
          actionProbabilities
        ),
      }

      return action
    },

    completeStep(outcome: StepOutcome): void {
      if (openStep === null) {
        throw new Error('completeStep() called without an open step')
      }

      // Extract next value estimate directly without copying the full forward output
      let nextValueEstimate = 0
      if (!outcome.terminated) {
        const nextOutput = trainable.forward(outcome.nextState)
        nextValueEstimate = computeValueEstimate(nextOutput)
        releaseOutput(nextOutput)
      }
      const transition: ActorCriticTransition = {
        state: openStep.state,
        rawOutput: openStep.rawOutput,
        action: openStep.action,
        reward: outcome.reward,
        nextState: Float64Array.from(outcome.nextState),
        terminated: outcome.terminated,
        truncated: outcome.truncated,
        ...(outcome.info !== undefined ? { info: outcome.info } : {}),
        actionProbabilities: openStep.actionProbabilities,
        valueEstimate: openStep.valueEstimate,
        actionLogProbability: openStep.actionLogProbability,
        nextValueEstimate,
      }

      openStep = null
      const batch = collector.push(transition)
      if (batch !== null) {
        trainBatch(batch.transitions)
      }
    },

    startEpisode(info: StepEpisodeInfo): void {
      openStep = null
      collector.startEpisode(info.episodeIndex)
    },

    endEpisode(_result: StepEpisodeResult): void {
      if (openStep !== null) {
        throw new Error(
          'endEpisode() called with an open step. Each act() must be followed by completeStep() before endEpisode()'
        )
      }
      const batch = collector.endEpisode()
      if (batch !== null) {
        trainBatch(batch.transitions)
      }
    },

    finalize(): void {
      if (openStep !== null) {
        throw new Error(
          'finalize() called with an open step. Each act() must be followed by completeStep() before finalize()'
        )
      }
      const batch = collector.flush()
      if (batch !== null) {
        trainBatch(batch.transitions)
      }
      const optimizerMetrics = optimizer.flush(trainable)
      if (optimizerMetrics != null) emitUpdate(optimizerMetrics)
    },
  }
}

function validateConfig(config: PPOStepAgentConfig): void {
  if (!Number.isInteger(config.actionCount) || config.actionCount <= 0) {
    throw new Error('PPO action count must be a positive integer')
  }
  if (
    !Number.isFinite(config.discountFactor) ||
    config.discountFactor < 0 ||
    config.discountFactor > 1
  ) {
    throw new Error('PPO discount factor must be between 0 and 1')
  }
  if (!Number.isFinite(config.clipEpsilon) || config.clipEpsilon < 0) {
    throw new Error('PPO clip epsilon must be finite and non-negative')
  }
  if (
    !Number.isFinite(config.entropyCoefficient) ||
    config.entropyCoefficient < 0
  ) {
    throw new Error('PPO entropy coefficient must be finite and non-negative')
  }
  if (
    config.valueLossCoefficient !== undefined &&
    (!Number.isFinite(config.valueLossCoefficient) ||
      config.valueLossCoefficient < 0)
  ) {
    throw new Error(
      'PPO value loss coefficient must be finite and non-negative'
    )
  }
  if (
    config.gaeLambda !== undefined &&
    (!Number.isFinite(config.gaeLambda) ||
      config.gaeLambda < 0 ||
      config.gaeLambda > 1)
  ) {
    throw new Error('PPO GAE lambda must be between 0 and 1')
  }
  if (!Number.isInteger(config.minibatchSize) || config.minibatchSize <= 0) {
    throw new Error('PPO minibatch size must be a positive integer')
  }
  if (!Number.isInteger(config.epochs) || config.epochs <= 0) {
    throw new Error('PPO epochs must be a positive integer')
  }
}
