import type {
  PPOImportanceSamplingConfig,
  PPOStepAgentConfig,
} from '@neat-evolution/rl-core'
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
export const ASTEROIDS_PPO_VECTOR_RESEARCH_PROFILE_NAME =
  'verified-semantic-vector-ppo-v1' as const
export const ASTEROIDS_PPO_FULL_DECISION_BUDGET = 10_000_000
/** Largest complete 1,024-transition rollout budget not exceeding 10 million. */
export const ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET = 9_999_360
export const ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT = 128
export const ASTEROIDS_PPO_EPOCHS = 4
export const ASTEROIDS_CONTEXT_CALIBRATION_DECISIONS = 10_240
export const ASTEROIDS_CONTEXT_CALIBRATION_CORPUS_SHA256 =
  'd02e85f9158747357ac5c24132c4bc849770d68011efe0e76779a35a06d9103c' as const

/** Experimental candidate; uniform PPO remains the production control. */
export const ASTEROIDS_CONTEXT_IMPORTANCE_SAMPLING: Readonly<PPOImportanceSamplingConfig> =
  {
    kind: 'stratified-with-replacement',
    strata: [
      { key: 'engagement', targetMass: 0.095 },
      { key: 'projectile-resolution', targetMass: 0.165 },
      { key: 'avoidance', targetMass: 0.14 },
      { key: 'transition', targetMass: 0.15 },
      { key: 'navigation', targetMass: 0.1 },
      { key: 'quiet', targetMass: 0.34 },
      { key: 'unknown', targetMass: 0.01 },
    ],
    fallbackStratum: 'unknown',
    stratumPath: ['decisionContext', 'category'],
  }

export function enableAsteroidsContextImportanceSampling(
  profile: AsteroidsPPOResearchProfile
): AsteroidsPPOResearchProfile {
  return {
    ...profile,
    ppo: {
      ...profile.ppo,
      importanceSampling: structuredClone(
        ASTEROIDS_CONTEXT_IMPORTANCE_SAMPLING
      ),
    },
  }
}

export interface AsteroidsPPOResearchProfileOptions {
  totalDecisions?: number
  observationEncoding?: AsteroidsPolicyEncoding
}

export interface AsteroidsPPOResearchProfile {
  version: typeof ASTEROIDS_PPO_RESEARCH_PROFILE_VERSION
  name:
    | typeof ASTEROIDS_PPO_RESEARCH_PROFILE_NAME
    | typeof ASTEROIDS_PPO_VECTOR_RESEARCH_PROFILE_NAME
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
    streams: number
    decisionsPerStream: 128
    batchTransitions: number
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
  return createProfile(options, {
    name: ASTEROIDS_PPO_RESEARCH_PROFILE_NAME,
    streams: 1,
    minibatchSize: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
  })
}

export function createAsteroidsPPOVectorResearchProfile(
  options: AsteroidsPPOResearchProfileOptions = {}
): AsteroidsPPOResearchProfile {
  return createProfile(
    {
      ...options,
      totalDecisions:
        options.totalDecisions ?? ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET,
    },
    {
      name: ASTEROIDS_PPO_VECTOR_RESEARCH_PROFILE_NAME,
      streams: 8,
      minibatchSize: 256,
    }
  )
}

function createProfile(
  options: AsteroidsPPOResearchProfileOptions,
  shape: {
    name: AsteroidsPPOResearchProfile['name']
    streams: number
    minibatchSize: number
  }
): AsteroidsPPOResearchProfile {
  const totalDecisions =
    options.totalDecisions ?? ASTEROIDS_PPO_FULL_DECISION_BUDGET
  if (!Number.isSafeInteger(totalDecisions) || totalDecisions <= 0) {
    throw new Error('Asteroids PPO total decisions must be a positive integer')
  }
  const batchTransitions = shape.streams * ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT
  if (totalDecisions % batchTransitions !== 0) {
    throw new Error(
      `Asteroids PPO total decisions must be divisible by ${batchTransitions}`
    )
  }
  const observationEncoding =
    options.observationEncoding ?? ASTEROIDS_DEFAULT_POLICY_ENCODING
  const maximumRollouts = Math.ceil(totalDecisions / batchTransitions)
  const minibatchesPerEpoch = batchTransitions / shape.minibatchSize
  const maximumOptimizerUpdates =
    maximumRollouts * ASTEROIDS_PPO_EPOCHS * minibatchesPerEpoch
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
    minibatchSize: shape.minibatchSize,
    epochs: ASTEROIDS_PPO_EPOCHS,
    trajectoryConfig: {
      rolloutLength: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
      batchTransitions,
    },
  }
  return {
    version: ASTEROIDS_PPO_RESEARCH_PROFILE_VERSION,
    name: shape.name,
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
      streams: shape.streams,
      decisionsPerStream: ASTEROIDS_PPO_DECISIONS_PER_ROLLOUT,
      batchTransitions,
    },
    totalDecisions,
    maximumRollouts,
    maximumOptimizerUpdates,
    scheduleClock: 'accepted-optimizer-update',
    ppo,
  }
}
