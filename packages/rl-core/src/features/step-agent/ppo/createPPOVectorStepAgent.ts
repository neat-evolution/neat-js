import type { TrainableExecutor } from '@neat-evolution/executor'
import { createOptimizer } from '@neat-evolution/optimizer'
import { sampleGroupedCategoricalAction } from '../../action-space/groupedCategorical.js'
import type {
  ActorCriticOpenStep,
  ActorCriticTransition,
} from '../../actor-critic/types.js'
import { validateDiscretePolicyOutput } from '../../policy/DiscretePolicy.js'
import {
  computeActionLogProbability,
  computeActionLogProbabilityFromLogs,
} from '../../policy-gradient/actionLogProbabilities.js'
import {
  SynchronousStreamCollector,
  type SynchronousStreamCollectorState,
} from '../../trajectory/SynchronousStreamCollector.js'
import type { StepAgent } from '../core/StepAgent.js'
import type {
  StepEpisodeInfo,
  StepEpisodeResult,
  StepOutcome,
} from '../core/StepTypes.js'
import { createPPOConfigSignature, normalizePPOConfig } from './config.js'
import { createPPOTrainer, type PPOTrainerInitialState } from './PPOTrainer.js'
import type { PPOStepAgentCallbacks, PPOStepAgentConfig } from './types.js'

const EMPTY_OUTPUT = new Float64Array(0)
export const PPO_VECTOR_LEARNER_STATE_VERSION = 1 as const

export interface PPOVectorStepAgentConfig {
  streams: number
  ppo: PPOStepAgentConfig
}

export interface PPOVectorLearnerState {
  version: typeof PPO_VECTOR_LEARNER_STATE_VERSION
  configSignature: string
  streamCount: number
  collector: SynchronousStreamCollectorState<ActorCriticTransition>
  trainer: PPOTrainerInitialState
  randomDrawCount: number
  episodeActive: boolean[]
  finalized: boolean
}

export interface PPOVectorStepAgent {
  readonly streamAgents: readonly StepAgent[]
  toJSON(): PPOVectorLearnerState
  finalize(): void
}

/**
 * One shared PPO learner with independent chronological environment streams.
 * Optimization starts only after every stream reaches the rollout horizon.
 */
export function createPPOVectorStepAgent(
  trainable: TrainableExecutor,
  sourceConfig: PPOVectorStepAgentConfig,
  rng: () => number,
  callbacks: PPOStepAgentCallbacks = {},
  initialState?: PPOVectorLearnerState
): PPOVectorStepAgent {
  const { streams, ppo } = sourceConfig
  if (!Number.isSafeInteger(streams) || streams <= 0) {
    throw new Error('PPO vector stream count must be positive')
  }
  if (ppo.normalization != null) {
    throw new Error(
      'PPO vector observation/reward normalization is not supported in version 1'
    )
  }
  const rolloutLength = ppo.trajectoryConfig.rolloutLength
  if (rolloutLength === 'episode') {
    throw new Error('PPO vector rollouts require a fixed per-stream length')
  }
  if (ppo.trajectoryConfig.minRolloutLength != null) {
    throw new Error('PPO vector rollouts do not use a minimum rollout length')
  }
  if (ppo.trajectoryConfig.batchTransitions !== streams * rolloutLength) {
    throw new Error(
      'PPO vector batch transitions must equal streams times rollout length'
    )
  }
  const normalized = normalizePPOConfig(ppo)
  const optimizerState = createOptimizer(ppo.optimizer).toJSON()
  const configSignature = createPPOConfigSignature(normalized, optimizerState)
  validateInitialState(initialState, configSignature, streams)
  const collector = new SynchronousStreamCollector<ActorCriticTransition>(
    { streamCount: streams, rolloutLength },
    initialState?.collector
  )
  let randomDrawCount = 0
  const random = (): number => {
    randomDrawCount++
    return rng()
  }
  if (initialState != null) {
    for (let index = 0; index < initialState.randomDrawCount; index++) rng()
    randomDrawCount = initialState.randomDrawCount
  }
  const trainer = createPPOTrainer(
    trainable,
    ppo,
    normalized,
    random,
    callbacks,
    initialState?.trainer
  )
  const openSteps = new Array<ActorCriticOpenStep | null>(streams).fill(null)
  const episodeActive =
    initialState?.episodeActive.slice() ??
    new Array<boolean>(streams).fill(false)
  let finalized = initialState?.finalized ?? false

  const streamAgents = Array.from({ length: streams }, (_, streamIndex) =>
    createStreamAgent(streamIndex)
  )

  function createStreamAgent(streamIndex: number): StepAgent {
    return {
      act(observation): Float64Array {
        assertUsable(finalized)
        if (episodeActive[streamIndex] !== true) {
          throw new Error(
            `PPO vector stream ${streamIndex} has no active episode`
          )
        }
        if (openSteps[streamIndex] != null) {
          throw new Error(
            `PPO vector stream ${streamIndex} must complete its open step`
          )
        }
        const state = Float64Array.from(observation)
        const softmaxContext = trainable.forwardWithSoftmaxContext?.(state)
        const output = softmaxContext?.output ?? trainable.forward(state)
        validateDiscretePolicyOutput(
          output,
          normalized.policy,
          `PPO vector rollout output for stream ${streamIndex}`
        )
        const actionProbabilities = output.slice(
          0,
          normalized.policyOutputCount
        )
        const action = sampleGroupedCategoricalAction(
          actionProbabilities,
          normalized.factorSizes,
          random
        )
        openSteps[streamIndex] = {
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
        validateOutcome(outcome)
        const openStep = openSteps[streamIndex]
        if (openStep == null) {
          throw new Error(
            `PPO vector stream ${streamIndex} completed no open step`
          )
        }
        const nextState = Float64Array.from(outcome.nextState)
        let nextValueEstimate = 0
        if (!outcome.terminated) {
          const nextOutput = trainable.forward(nextState)
          validateDiscretePolicyOutput(
            nextOutput,
            normalized.policy,
            `PPO vector next-state output for stream ${streamIndex}`
          )
          nextValueEstimate = nextOutput[normalized.policyOutputCount] as number
        }
        const transition: ActorCriticTransition = {
          state: openStep.state,
          rawOutput: EMPTY_OUTPUT,
          action: openStep.action,
          reward: outcome.reward,
          nextState,
          terminated: outcome.terminated,
          truncated: outcome.truncated,
          ...(outcome.info === undefined ? {} : { info: outcome.info }),
          actionProbabilities: openStep.actionProbabilities,
          valueEstimate: openStep.valueEstimate,
          actionLogProbability: openStep.actionLogProbability,
          nextValueEstimate,
        }
        openSteps[streamIndex] = null
        const batch = collector.push(streamIndex, transition)
        if (batch != null) trainer.trainTrajectories(batch.trajectories)
      },

      startEpisode(_info: StepEpisodeInfo): void {
        assertUsable(finalized)
        if (episodeActive[streamIndex] === true) {
          throw new Error(
            `PPO vector stream ${streamIndex} already has an active episode`
          )
        }
        episodeActive[streamIndex] = true
      },

      endEpisode(_result: StepEpisodeResult): void {
        assertUsable(finalized)
        if (episodeActive[streamIndex] !== true) {
          throw new Error(
            `PPO vector stream ${streamIndex} has no episode to end`
          )
        }
        if (openSteps[streamIndex] != null) {
          throw new Error(
            `PPO vector stream ${streamIndex} cannot end with an open step`
          )
        }
        episodeActive[streamIndex] = false
      },

      finalize(): void {
        // The shared parent owns optimizer flush/finalization.
      },
    }
  }

  return {
    streamAgents,
    toJSON() {
      if (openSteps.some((step) => step != null)) {
        throw new Error('Cannot save a PPO vector learner with open steps')
      }
      return {
        version: PPO_VECTOR_LEARNER_STATE_VERSION,
        configSignature,
        streamCount: streams,
        collector: collector.toJSON(),
        trainer: trainer.toJSON(),
        randomDrawCount,
        episodeActive: episodeActive.slice(),
        finalized,
      }
    },
    finalize() {
      if (finalized) return
      if (openSteps.some((step) => step != null)) {
        throw new Error('Cannot finalize a PPO vector learner with open steps')
      }
      if (episodeActive.some(Boolean)) {
        throw new Error(
          'Cannot finalize a PPO vector learner during an episode'
        )
      }
      if (!collector.isEmpty()) {
        throw new Error('Cannot finalize an incomplete synchronous PPO rollout')
      }
      trainer.flush()
      finalized = true
    },
  }
}

function validateInitialState(
  state: PPOVectorLearnerState | undefined,
  configSignature: string,
  streams: number
): void {
  if (state == null) return
  if (state.version !== PPO_VECTOR_LEARNER_STATE_VERSION) {
    throw new Error(`Unsupported PPO vector learner version ${state.version}`)
  }
  if (
    state.configSignature !== configSignature ||
    state.streamCount !== streams ||
    state.episodeActive.length !== streams
  ) {
    throw new Error('PPO vector learner state configuration mismatch')
  }
}

function validateOutcome(outcome: StepOutcome): void {
  if (!Number.isFinite(outcome.reward)) {
    throw new Error('PPO vector reward must be finite')
  }
  for (let index = 0; index < outcome.nextState.length; index++) {
    if (!Number.isFinite(outcome.nextState[index])) {
      throw new Error(`PPO vector next state at index ${index} must be finite`)
    }
  }
}

function assertUsable(finalized: boolean): void {
  if (finalized) throw new Error('PPO vector learner has been finalized')
}
