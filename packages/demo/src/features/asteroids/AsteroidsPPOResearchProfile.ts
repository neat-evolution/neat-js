import type { PPOStepAgentConfig } from '@neat-evolution/rl-core'
import {
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_LEARNING_REWARD_SCALE,
} from './AsteroidsEnvironment.js'
import {
  ASTEROIDS_DEFAULT_POLICY_ENCODING,
  type AsteroidsPolicyEncoding,
  asteroidsPolicyInputCount,
} from './AsteroidsPolicyObservation.js'
import {
  ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
  ASTEROIDS_REFERENCE_HIDDEN_SIZE,
} from './AsteroidsReferenceActorCritic.js'

export const ASTEROIDS_PPO_RESEARCH_PROFILE_VERSION = 1 as const
export const ASTEROIDS_PPO_RESEARCH_PROFILE_NAME =
  'verified-semantic-ppo-v1' as const
export const ASTEROIDS_PPO_FULL_DECISION_BUDGET = 10_000_000
export const ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT = 128
export const ASTEROIDS_PPO_EPOCHS = 4

export interface AsteroidsPPOResearchProfileOptions {
  totalDecisions?: number
  observationEncoding?: AsteroidsPolicyEncoding
}

export interface AsteroidsPPOResearchProfile {
  version: typeof ASTEROIDS_PPO_RESEARCH_PROFILE_VERSION
  name: typeof ASTEROIDS_PPO_RESEARCH_PROFILE_NAME
  observationEncoding: AsteroidsPolicyEncoding
  inputCount: number
  actionCount: number
  frameSkip: 4
  stickyActionProbability: 0.25
  maxResetNoops: 30
  reward: {
    kind: 'scale-native'
    scale: number
  }
  model: {
    architectureHash: typeof ASTEROIDS_REFERENCE_ARCHITECTURE_HASH
    hiddenSizes: readonly [number, number]
    hiddenActivation: 'tanh'
    hiddenGain: number
    actorGain: 0.01
    criticGain: 1
  }
  rollout: {
    streams: 1
    decisionsPerStream: 128
    batchTransitions: 128
  }
  totalDecisions: number
  maximumRollouts: number
  maximumOptimizerUpdates: number
  scheduleClock: 'accepted-optimizer-update'
  ppo: PPOStepAgentConfig
}

export function createAsteroidsPPOResearchProfile(
  options: AsteroidsPPOResearchProfileOptions = {}
): AsteroidsPPOResearchProfile {
  const totalDecisions =
    options.totalDecisions ?? ASTEROIDS_PPO_FULL_DECISION_BUDGET
  if (!Number.isSafeInteger(totalDecisions) || totalDecisions <= 0) {
    throw new Error('Asteroids PPO total decisions must be a positive integer')
  }
  if (totalDecisions % ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT !== 0) {
    throw new Error(
      `Asteroids PPO total decisions must be divisible by ${ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT}`
    )
  }
  const observationEncoding =
    options.observationEncoding ?? ASTEROIDS_DEFAULT_POLICY_ENCODING
  const maximumRollouts = Math.ceil(
    totalDecisions / ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT
  )
  const maximumOptimizerUpdates = maximumRollouts * ASTEROIDS_PPO_EPOCHS
  const ppo: PPOStepAgentConfig = {
    optimizer: {
      kind: 'adam',
      learningRate: {
        kind: 'linear',
        initialValue: 0.00025,
        finalValue: 0,
        totalSteps: maximumOptimizerUpdates,
      },
      epsilon: 1e-5,
      clipGlobalNorm: 0.5,
    },
    policy: { kind: 'categorical', categories: ASTEROIDS_ACTION_COUNT },
    discountFactor: 0.99,
    gaeLambda: 0.95,
    clipRange: 0.1,
    entropyCoefficient: 0.01,
    valueLossCoefficient: 0.5,
    valueClipRange: 0.1,
    targetKL: 0.015,
    normalizeAdvantages: true,
    minibatchSize: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
    epochs: ASTEROIDS_PPO_EPOCHS,
    trajectoryConfig: {
      rolloutLength: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
      batchTransitions: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
    },
  }
  return {
    version: ASTEROIDS_PPO_RESEARCH_PROFILE_VERSION,
    name: ASTEROIDS_PPO_RESEARCH_PROFILE_NAME,
    observationEncoding,
    inputCount: asteroidsPolicyInputCount(observationEncoding),
    actionCount: ASTEROIDS_ACTION_COUNT,
    frameSkip: 4,
    stickyActionProbability: 0.25,
    maxResetNoops: 30,
    reward: {
      kind: 'scale-native',
      scale: 1 / ASTEROIDS_LEARNING_REWARD_SCALE,
    },
    model: {
      architectureHash: ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
      hiddenSizes: [
        ASTEROIDS_REFERENCE_HIDDEN_SIZE,
        ASTEROIDS_REFERENCE_HIDDEN_SIZE,
      ],
      hiddenActivation: 'tanh',
      hiddenGain: Math.SQRT2,
      actorGain: 0.01,
      criticGain: 1,
    },
    rollout: {
      streams: 1,
      decisionsPerStream: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
      batchTransitions: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
    },
    totalDecisions,
    maximumRollouts,
    maximumOptimizerUpdates,
    scheduleClock: 'accepted-optimizer-update',
    ppo,
  }
}
