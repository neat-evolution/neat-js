import type { OptimizerState } from '@neat-evolution/optimizer'
import { resolveDiscretePolicy } from '../../policy/DiscretePolicy.js'
import { normalizeScalarSchedule } from '../../schedule/ScalarSchedule.js'
import type {
  NormalizedNormalizationOptions,
  NormalizedPPOConfig,
  PPONormalizationOptions,
  PPOStepAgentConfig,
} from './types.js'

export function normalizePPOConfig(
  config: PPOStepAgentConfig
): NormalizedPPOConfig {
  const resolvedPolicy = resolveDiscretePolicy(config.policy)
  assertProbability(config.discountFactor, 'PPO discount factor')
  assertNonnegativeFinite(config.entropyCoefficient, 'PPO entropy coefficient')
  const valueLossCoefficient = config.valueLossCoefficient ?? 0.5
  assertNonnegativeFinite(valueLossCoefficient, 'PPO value loss coefficient')
  const gaeLambda = config.gaeLambda ?? 0.95
  assertProbability(gaeLambda, 'PPO GAE lambda')
  if (config.targetKL != null) {
    assertPositiveFinite(config.targetKL, 'PPO target KL')
  }
  if (
    !Number.isSafeInteger(config.minibatchSize) ||
    config.minibatchSize <= 0
  ) {
    throw new Error('PPO minibatch size must be a positive integer')
  }
  if (!Number.isSafeInteger(config.epochs) || config.epochs <= 0) {
    throw new Error('PPO epochs must be a positive integer')
  }
  return {
    updatesEnabled: config.updatesEnabled !== false,
    policy: structuredClone(config.policy),
    ...resolvedPolicy,
    discountFactor: config.discountFactor,
    clipRange: normalizeScalarSchedule(config.clipRange, 'PPO clip range'),
    entropyCoefficient: config.entropyCoefficient,
    valueLossCoefficient,
    ...(config.valueClipRange == null
      ? {}
      : {
          valueClipRange: normalizeScalarSchedule(
            config.valueClipRange,
            'PPO value clip range'
          ),
        }),
    ...(config.targetKL == null ? {} : { targetKL: config.targetKL }),
    gaeLambda,
    normalizeAdvantages: config.normalizeAdvantages !== false,
    ...(config.normalization?.observations == null
      ? {}
      : {
          observationNormalization: normalizeNormalizationOptions(
            config.normalization.observations,
            'PPO observation normalization'
          ),
        }),
    ...(config.normalization?.rewards == null
      ? {}
      : {
          rewardNormalization: normalizeNormalizationOptions(
            config.normalization.rewards,
            'PPO reward normalization'
          ),
        }),
    minibatchSize: config.minibatchSize,
    epochs: config.epochs,
    trajectoryConfig: structuredClone(config.trajectoryConfig),
    ...(config.importanceSampling == null
      ? {}
      : {
          importanceSampling: normalizeImportanceSampling(
            config.importanceSampling
          ),
        }),
  }
}

function normalizeImportanceSampling(
  config: NonNullable<PPOStepAgentConfig['importanceSampling']>
): NonNullable<NormalizedPPOConfig['importanceSampling']> {
  if (config.kind !== 'stratified-with-replacement') {
    throw new Error('Unsupported PPO importance-sampling kind')
  }
  if (config.strata.length === 0) {
    throw new Error('PPO importance sampling requires at least one stratum')
  }
  const keys = new Set<string>()
  let mass = 0
  for (const stratum of config.strata) {
    if (stratum.key.length === 0 || keys.has(stratum.key)) {
      throw new Error('PPO importance-sampling stratum keys must be unique')
    }
    assertPositiveFinite(
      stratum.targetMass,
      `PPO importance-sampling mass for ${stratum.key}`
    )
    keys.add(stratum.key)
    mass += stratum.targetMass
  }
  if (!keys.has(config.fallbackStratum)) {
    throw new Error('PPO importance-sampling fallback must name a stratum')
  }
  if (
    config.stratumPath != null &&
    (config.stratumPath.length === 0 ||
      config.stratumPath.some((segment) => segment.length === 0))
  ) {
    throw new Error('PPO importance-sampling metadata path must be non-empty')
  }
  return {
    kind: config.kind,
    strata: config.strata.map(({ key, targetMass }) => ({
      key,
      targetMass: targetMass / mass,
    })),
    fallbackStratum: config.fallbackStratum,
    ...(config.stratumPath == null
      ? {}
      : { stratumPath: [...config.stratumPath] }),
  }
}

export function createPPOConfigSignature(
  config: NormalizedPPOConfig,
  optimizerState: OptimizerState
): string {
  return JSON.stringify({
    ...config,
    optimizer: optimizerState.config,
  })
}

function normalizeNormalizationOptions(
  options: PPONormalizationOptions,
  label: string
): NormalizedNormalizationOptions {
  const clip = options.clip ?? 10
  const epsilon = options.epsilon ?? 1e-8
  assertPositiveFinite(clip, `${label} clip`)
  assertPositiveFinite(epsilon, `${label} epsilon`)
  return { clip, epsilon }
}

function assertProbability(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label} must be between 0 and 1`)
  }
}

function assertNonnegativeFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be finite and non-negative`)
  }
}

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be finite and positive`)
  }
}
