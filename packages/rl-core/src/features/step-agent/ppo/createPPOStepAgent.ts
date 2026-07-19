import type {
  StaticExecutor,
  TrainableExecutor,
} from '@neat-evolution/executor'
import { createOptimizer } from '@neat-evolution/optimizer'
import { sampleGroupedCategoricalAction } from '../../action-space/groupedCategorical.js'
import type {
  ActorCriticOpenStep,
  ActorCriticTransition,
} from '../../actor-critic/types.js'
import {
  createRunningMeanVariance,
  type RunningMeanVariance,
  type RunningMeanVarianceState,
  restoreRunningMeanVariance,
} from '../../normalization/RunningMeanVariance.js'
import {
  resolveDiscretePolicy,
  validateDiscretePolicyOutput,
} from '../../policy/DiscretePolicy.js'
import {
  computeActionLogProbability,
  computeActionLogProbabilityFromLogs,
} from '../../policy-gradient/actionLogProbabilities.js'
import { TrajectoryBatchCollector } from '../../trajectory/TrajectoryBatchCollector.js'
import type { StepAgent } from '../core/StepAgent.js'
import type {
  StepEpisodeInfo,
  StepEpisodeResult,
  StepOutcome,
} from '../core/StepTypes.js'
import { createPPOConfigSignature, normalizePPOConfig } from './config.js'
import { createPPOTrainer } from './PPOTrainer.js'
import { validatePPOInitialState, validatePPORestoredState } from './state.js'
import {
  PPO_FROZEN_POLICY_STATE_VERSION,
  PPO_LEARNER_STATE_VERSION,
  type PPOFrozenPolicyState,
  type PPOLearnerState,
  type PPOStepAgent,
  type PPOStepAgentCallbacks,
  type PPOStepAgentConfig,
} from './types.js'

export * from './types.js'

const EMPTY_OUTPUT = new Float64Array(0)

/**
 * Coordinate PPO's environment lifecycle and immutable rollout collection.
 * Optimization, configuration, and restore validation live in dedicated PPO
 * feature modules so this object remains focused on the StepAgent protocol.
 */
export function createPPOStepAgent(
  trainable: TrainableExecutor,
  config: PPOStepAgentConfig,
  rng: () => number,
  callbacks: PPOStepAgentCallbacks = {},
  initialState?: PPOLearnerState
): PPOStepAgent {
  const normalized = normalizePPOConfig(config)
  const freshOptimizerState = createOptimizer(config.optimizer).toJSON()
  const configSignature = createPPOConfigSignature(
    normalized,
    freshOptimizerState
  )
  validatePPOInitialState(initialState, configSignature)

  const collector = new TrajectoryBatchCollector<ActorCriticTransition>(
    config.trajectoryConfig,
    initialState?.collector
  )
  let observationMoments = restoreOptionalMoments(
    initialState?.observationMoments
  )
  let rewardReturnMoments = restoreOptionalMoments(
    initialState?.rewardReturnMoments
  )
  if (
    normalized.observationNormalization == null &&
    observationMoments != null
  ) {
    throw new Error(
      'PPO learner state contains observation normalization for a disabled configuration'
    )
  }
  if (normalized.rewardNormalization == null && rewardReturnMoments != null) {
    throw new Error(
      'PPO learner state contains reward normalization for a disabled configuration'
    )
  }
  if (normalized.rewardNormalization != null && rewardReturnMoments == null) {
    if (initialState != null) {
      throw new Error('PPO learner state is missing reward normalization')
    }
    rewardReturnMoments = createRunningMeanVariance(1)
  }
  let pendingObservation =
    initialState?.pendingObservation == null
      ? undefined
      : structuredClone(initialState.pendingObservation)

  let randomDrawCount = 0
  const random = (): number => {
    randomDrawCount++
    return rng()
  }
  const trainer = createPPOTrainer(
    trainable,
    config,
    normalized,
    random,
    callbacks,
    initialState
  )
  validatePPORestoredState(
    initialState,
    normalized,
    observationMoments,
    rewardReturnMoments,
    pendingObservation
  )
  if (initialState != null) {
    for (let index = 0; index < initialState.randomDrawCount; index++) rng()
    randomDrawCount = initialState.randomDrawCount
  }

  let openStep: ActorCriticOpenStep | null = null
  let episodeActive = initialState?.episodeActive ?? false
  let finalized = initialState?.finalized ?? false
  let discountedRewardReturn = initialState?.discountedRewardReturn ?? 0

  function normalizeActionObservation(observation: Float64Array): Float64Array {
    if (normalized.observationNormalization == null) {
      return Float64Array.from(observation)
    }
    if (
      pendingObservation != null &&
      equalValues(observation, pendingObservation.raw)
    ) {
      const result = pendingObservation.normalized
      pendingObservation = undefined
      return result
    }
    pendingObservation = undefined
    return updateAndNormalizeObservation(observation)
  }

  function updateAndNormalizeObservation(
    observation: Float64Array
  ): Float64Array {
    const options = normalized.observationNormalization
    if (options == null) return Float64Array.from(observation)
    observationMoments ??= createRunningMeanVariance(observation.length)
    if (observationMoments.dimension !== observation.length) {
      throw new Error(
        `PPO observation dimension changed from ${observationMoments.dimension} to ${observation.length}`
      )
    }
    observationMoments.update(observation)
    const output = new Float64Array(observation.length)
    return observationMoments.normalize(
      observation,
      output,
      options.clip,
      options.epsilon
    )
  }

  function normalizeReward(outcome: StepOutcome): number {
    const options = normalized.rewardNormalization
    if (options == null) return outcome.reward
    const moments = rewardReturnMoments
    if (moments == null) {
      throw new Error('PPO reward normalizer state is missing')
    }
    discountedRewardReturn =
      outcome.reward + normalized.discountFactor * discountedRewardReturn
    const sample = new Float64Array([discountedRewardReturn])
    moments.update(sample)
    const standardDeviation =
      moments.count < 2
        ? 1
        : Math.sqrt((moments.variance[0] as number) + options.epsilon)
    return Math.min(
      Math.max(outcome.reward / standardDeviation, -options.clip),
      options.clip
    )
  }

  const agent: PPOStepAgent = {
    act(observation): Float64Array {
      assertUsable(finalized)
      if (!episodeActive) {
        throw new Error('PPO act() requires an active episode')
      }
      if (openStep !== null) {
        throw new Error(
          'completeStep() must be called before act() opens another step'
        )
      }
      const state = normalizeActionObservation(observation)
      const softmaxContext = trainable.forwardWithSoftmaxContext?.(state)
      const output = softmaxContext?.output ?? trainable.forward(state)
      validateDiscretePolicyOutput(
        output,
        normalized.policy,
        'PPO rollout output'
      )
      const actionProbabilities = output.slice(0, normalized.policyOutputCount)
      const action = sampleGroupedCategoricalAction(
        actionProbabilities,
        normalized.factorSizes,
        random
      )
      openStep = {
        state,
        rawOutput: EMPTY_OUTPUT,
        action,
        actionProbabilities,
        valueEstimate: output[normalized.policyOutputCount] as number,
        actionLogProbability:
          softmaxContext == null
            ? computeActionLogProbability(action, actionProbabilities)
            : computeActionLogProbabilityFromLogs(
                action,
                softmaxContext.logProbabilities.subarray(
                  0,
                  normalized.policyOutputCount
                )
              ),
      }
      return action
    },

    completeStep(outcome): void {
      assertUsable(finalized)
      if (openStep === null) {
        throw new Error('completeStep() called without an open step')
      }
      validateOutcome(outcome)
      let nextValueEstimate = 0
      let nextState: Float64Array = Float64Array.from(outcome.nextState)
      if (!outcome.terminated) {
        nextState = updateAndNormalizeObservation(outcome.nextState)
        const nextOutput = trainable.forward(nextState)
        validateDiscretePolicyOutput(
          nextOutput,
          normalized.policy,
          'PPO next-state output'
        )
        nextValueEstimate = nextOutput[normalized.policyOutputCount] as number
        if (!outcome.truncated && normalized.observationNormalization != null) {
          pendingObservation = {
            raw: Float64Array.from(outcome.nextState),
            normalized: Float64Array.from(nextState),
          }
        }
      }
      const transition: ActorCriticTransition = {
        state: openStep.state,
        rawOutput: EMPTY_OUTPUT,
        action: openStep.action,
        reward: normalizeReward(outcome),
        nextState,
        terminated: outcome.terminated,
        truncated: outcome.truncated,
        ...(outcome.info === undefined ? {} : { info: outcome.info }),
        actionProbabilities: openStep.actionProbabilities,
        valueEstimate: openStep.valueEstimate,
        actionLogProbability: openStep.actionLogProbability,
        nextValueEstimate,
      }
      if (outcome.terminated || outcome.truncated) {
        discountedRewardReturn = 0
        pendingObservation = undefined
      }
      openStep = null
      const batch = collector.push(transition)
      if (batch != null) trainer.trainBatch(batch.transitions)
    },

    startEpisode(info: StepEpisodeInfo): void {
      assertUsable(finalized)
      if (episodeActive) {
        throw new Error('PPO startEpisode() called while an episode is active')
      }
      openStep = null
      episodeActive = true
      discountedRewardReturn = 0
      pendingObservation = undefined
      collector.startEpisode(info.episodeIndex)
    },

    endEpisode(_result: StepEpisodeResult): void {
      assertUsable(finalized)
      if (!episodeActive) {
        throw new Error('PPO endEpisode() called without an active episode')
      }
      if (openStep !== null) {
        throw new Error(
          'endEpisode() called with an open step. Each act() must be followed by completeStep() before endEpisode()'
        )
      }
      episodeActive = false
      discountedRewardReturn = 0
      pendingObservation = undefined
      const batch = collector.endEpisode()
      if (batch != null) trainer.trainBatch(batch.transitions)
    },

    finalize(): void {
      if (finalized) return
      if (openStep !== null) {
        throw new Error(
          'finalize() called with an open step. Each act() must be followed by completeStep() before finalize()'
        )
      }
      if (episodeActive) {
        throw new Error('finalize() called while an episode is active')
      }
      const batch = collector.flush()
      if (batch != null) trainer.trainBatch(batch.transitions)
      trainer.flush()
      finalized = true
    },

    toJSON(): PPOLearnerState {
      if (openStep !== null) {
        throw new Error('Cannot save PPO learner state with an open step')
      }
      const trainerState = trainer.toJSON()
      return {
        version: PPO_LEARNER_STATE_VERSION,
        configSignature,
        optimizer: trainerState.optimizer,
        collector: collector.toJSON(),
        randomDrawCount,
        episodeActive,
        finalized,
        discountedRewardReturn,
        targetKLEarlyStopCount: trainerState.targetKLEarlyStopCount,
        ...(trainerState.pendingDiagnostics == null
          ? {}
          : { pendingDiagnostics: trainerState.pendingDiagnostics }),
        ...(observationMoments == null
          ? {}
          : { observationMoments: observationMoments.toJSON() }),
        ...(rewardReturnMoments == null
          ? {}
          : { rewardReturnMoments: rewardReturnMoments.toJSON() }),
        ...(pendingObservation == null
          ? {}
          : { pendingObservation: structuredClone(pendingObservation) }),
      }
    },

    createFrozenAgent(executor): StepAgent {
      return createFrozenPPOStepAgent(executor, createFrozenPolicyState())
    },

    toFrozenPolicyState(): PPOFrozenPolicyState {
      return createFrozenPolicyState()
    },
  }

  function createFrozenPolicyState(): PPOFrozenPolicyState {
    if (!finalized) {
      throw new Error('PPO must be finalized before freezing its policy')
    }
    return {
      version: PPO_FROZEN_POLICY_STATE_VERSION,
      policy: structuredClone(normalized.policy),
      ...(normalized.observationNormalization == null
        ? {}
        : {
            observationNormalization: structuredClone(
              normalized.observationNormalization
            ),
          }),
      ...(observationMoments == null
        ? {}
        : { observationMoments: observationMoments.toJSON() }),
    }
  }

  return agent
}

export function createFrozenPPOStepAgent(
  executor: StaticExecutor,
  state: PPOFrozenPolicyState
): StepAgent {
  if (state.version !== PPO_FROZEN_POLICY_STATE_VERSION) {
    throw new Error(`Unsupported frozen PPO policy version ${state.version}`)
  }
  const policy = resolveDiscretePolicy(state.policy)
  const observationMoments = restoreOptionalMoments(state.observationMoments)
  if (
    (state.observationNormalization == null) !==
    (observationMoments == null)
  ) {
    throw new Error(
      'Frozen PPO policy must contain both observation normalization options and moments'
    )
  }
  return {
    act(observation): Float64Array {
      let input: Float64Array = Float64Array.from(observation)
      const options = state.observationNormalization
      if (options != null && observationMoments != null) {
        input = observationMoments.normalize(
          observation,
          new Float64Array(observation.length),
          options.clip,
          options.epsilon
        )
      }
      const rawOutput = executor.forward(input)
      const output =
        rawOutput instanceof Float64Array
          ? rawOutput
          : Float64Array.from(rawOutput)
      validateDiscretePolicyOutput(output, state.policy, 'Frozen PPO output')
      return output.slice(0, policy.policyOutputCount)
    },
    completeStep(): void {},
    startEpisode(): void {},
    endEpisode(): void {},
    finalize(): void {},
    createFrozenAgent(nextExecutor) {
      return createFrozenPPOStepAgent(nextExecutor, state)
    },
  }
}

function restoreOptionalMoments(
  state: RunningMeanVarianceState | undefined
): RunningMeanVariance | undefined {
  return state == null ? undefined : restoreRunningMeanVariance(state)
}

function equalValues(left: Float64Array, right: Float64Array): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false
  }
  return true
}

function validateOutcome(outcome: StepOutcome): void {
  if (!Number.isFinite(outcome.reward)) {
    throw new Error('PPO reward must be finite')
  }
  for (let index = 0; index < outcome.nextState.length; index++) {
    if (!Number.isFinite(outcome.nextState[index])) {
      throw new Error(`PPO next state at index ${index} must be finite`)
    }
  }
}

function assertUsable(finalized: boolean): void {
  if (finalized) throw new Error('PPO agent has been finalized')
}
