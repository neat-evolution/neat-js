import type {
  LearnerUpdateMetrics,
  PPOTargetKLEarlyStopMetrics,
} from '@neat-evolution/evaluation-runtime'
import type { TrainableParameterSnapshot } from '@neat-evolution/executor'
import {
  createPPOEvaluationAgent,
  createPPOStepAgent,
  type PPOLearnerState,
  type PPORolloutMetrics,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import {
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsEpisodeBatch,
} from './AsteroidsEnvironment.js'
import {
  type AsteroidsPPOResearchProfile,
  createAsteroidsPPOResearchProfile,
} from './AsteroidsPPOResearchProfile.js'
import {
  ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
  createAsteroidsReferenceActorCritic,
} from './AsteroidsReferenceActorCritic.js'

export const ASTEROIDS_STANDALONE_PPO_CHECKPOINT_VERSION = 1 as const
export const ASTEROIDS_STANDALONE_PPO_REPORT_VERSION = 1 as const

export interface AsteroidsStandalonePPODiagnostics {
  rollouts: number
  transitions: number
  optimizerUpdates: number
  optimizerSamples: number
  acceptedMinibatches: number
  rejectedMinibatches: number
  actionCounts: number[]
  lastUpdate: LearnerUpdateMetrics | undefined
  lastRollout: PPORolloutMetrics | undefined
  lastKLRejection: PPOTargetKLEarlyStopMetrics | undefined
}

export interface AsteroidsStandalonePPOCheckpoint {
  version: typeof ASTEROIDS_STANDALONE_PPO_CHECKPOINT_VERSION
  profile: AsteroidsPPOResearchProfile
  modelSeed: string
  trainingSeed: string
  architectureHash: typeof ASTEROIDS_REFERENCE_ARCHITECTURE_HASH
  parameterSnapshot: TrainableParameterSnapshot
  learner: PPOLearnerState
  decisions: number
  emulatorFrames: number
  nextEpisodeIndex: number
  diagnostics: AsteroidsStandalonePPODiagnostics
  continuation: 'fresh-episode-boundary'
}

export interface AsteroidsStandalonePPOSession {
  readonly profile: AsteroidsPPOResearchProfile
  readonly decisions: number
  readonly diagnostics: Readonly<AsteroidsStandalonePPODiagnostics>
  train(decisions: number): Promise<AsteroidsEpisodeBatch>
  evaluate(options: {
    seed: string
    episodes: number
    maxEpisodeSteps: number
  }): Promise<AsteroidsEpisodeBatch>
  checkpoint(): AsteroidsStandalonePPOCheckpoint
  finalize(): void
}

export interface AsteroidsStandalonePPOSessionOptions {
  profile: AsteroidsPPOResearchProfile
  modelSeed: string
  trainingSeed: string
  checkpoint?: AsteroidsStandalonePPOCheckpoint
}

export interface AsteroidsStandalonePPORunOptions {
  totalDecisions: number
  modelSeed?: string
  trainingSeed?: string
  validationSeed?: string
  heldOutSeed?: string
  validationEpisodes?: number
  heldOutEpisodes?: number
  evaluationMaxEpisodeSteps?: number
}

export interface AsteroidsStandalonePPOReport {
  version: typeof ASTEROIDS_STANDALONE_PPO_REPORT_VERSION
  profile: AsteroidsPPOResearchProfile
  architectureHash: typeof ASTEROIDS_REFERENCE_ARCHITECTURE_HASH
  parameterCount: number
  seeds: {
    model: string
    training: string
    validation: string
    heldOut: string
  }
  preTrainingValidation: AsteroidsEpisodeBatch
  training: AsteroidsEpisodeBatch
  postTrainingValidation: AsteroidsEpisodeBatch
  heldOut: AsteroidsEpisodeBatch
  diagnostics: AsteroidsStandalonePPODiagnostics
  checkpoint: AsteroidsStandalonePPOCheckpoint
  elapsedMs: number
}

export function createAsteroidsStandalonePPOSession(
  options: AsteroidsStandalonePPOSessionOptions
): AsteroidsStandalonePPOSession {
  const checkpoint = options.checkpoint
  if (checkpoint != null) validateCheckpoint(checkpoint, options)
  const model = createAsteroidsReferenceActorCritic(options.modelSeed)
  if (checkpoint != null) {
    model.executor.restoreParameterSnapshot?.(checkpoint.parameterSnapshot)
  }
  const diagnostics = cloneDiagnostics(
    checkpoint?.diagnostics ?? createEmptyDiagnostics(ASTEROIDS_ACTION_COUNT)
  )
  const agent = createPPOStepAgent(
    model.executor,
    options.profile.ppo,
    createRNG(`${options.trainingSeed}:policy`).gen,
    {
      onUpdate(update) {
        diagnostics.optimizerUpdates++
        diagnostics.optimizerSamples += update.samples
        diagnostics.lastUpdate = structuredClone(update)
      },
      onTargetKLEarlyStop(metrics) {
        diagnostics.rejectedMinibatches++
        diagnostics.lastKLRejection = structuredClone(metrics)
      },
      onMinibatchAccepted() {
        diagnostics.acceptedMinibatches++
      },
      onRollout(metrics) {
        diagnostics.rollouts++
        diagnostics.transitions += metrics.transitions
        for (let index = 0; index < metrics.actionCounts.length; index++) {
          diagnostics.actionCounts[index] =
            (diagnostics.actionCounts[index] ?? 0) +
            (metrics.actionCounts[index] ?? 0)
        }
        diagnostics.lastRollout = structuredClone(metrics)
      },
    },
    checkpoint?.learner
  )
  let totalDecisions = checkpoint?.decisions ?? 0
  let emulatorFrames = checkpoint?.emulatorFrames ?? 0
  let nextEpisodeIndex = checkpoint?.nextEpisodeIndex ?? 0
  let finalized = false

  const session: AsteroidsStandalonePPOSession = {
    profile: options.profile,
    get decisions() {
      return totalDecisions
    },
    get diagnostics() {
      return diagnostics
    },
    async train(decisions) {
      assertOpen(finalized)
      if (!Number.isSafeInteger(decisions) || decisions <= 0) {
        throw new Error('Standalone PPO training decisions must be positive')
      }
      if (decisions % options.profile.rollout.batchTransitions !== 0) {
        throw new Error(
          'Standalone PPO training chunks must end at a rollout boundary'
        )
      }
      if (totalDecisions + decisions > options.profile.totalDecisions) {
        throw new Error(
          'Standalone PPO training exceeds the declared profile budget'
        )
      }
      const environment = createEnvironment(options.profile, {
        episodes: 1,
        maxEpisodeSteps: Math.min(decisions, 108_000),
      })
      const batch = await environment.runAgent(agent, {
        seed: options.trainingSeed,
        totalDecisionBudget: decisions,
        episodeIndexOffset: nextEpisodeIndex,
      })
      totalDecisions += batch.seedPack.episodes.reduce(
        (sum, episode) => sum + episode.decisions,
        0
      )
      emulatorFrames += batch.seedPack.episodes.reduce(
        (sum, episode) => sum + episode.emulatorFrames,
        0
      )
      nextEpisodeIndex += batch.seedPack.episodes.length
      return batch
    },
    async evaluate(evaluationOptions) {
      assertOpen(finalized)
      const environment = createEnvironment(options.profile, {
        episodes: evaluationOptions.episodes,
        maxEpisodeSteps: evaluationOptions.maxEpisodeSteps,
      })
      const evaluationAgent = createPPOEvaluationAgent(
        model.executor.createSnapshot(),
        options.profile.ppo.policy
      )
      const result = await environment.runAgent(evaluationAgent, {
        seed: evaluationOptions.seed,
      })
      evaluationAgent.finalize()
      return result
    },
    checkpoint() {
      assertOpen(finalized)
      const parameterSnapshot = model.executor.createParameterSnapshot?.()
      if (parameterSnapshot == null) {
        throw new Error('Standalone PPO model cannot snapshot parameters')
      }
      return {
        version: ASTEROIDS_STANDALONE_PPO_CHECKPOINT_VERSION,
        profile: structuredClone(options.profile),
        modelSeed: options.modelSeed,
        trainingSeed: options.trainingSeed,
        architectureHash: ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
        parameterSnapshot,
        learner: agent.toJSON(),
        decisions: totalDecisions,
        emulatorFrames,
        nextEpisodeIndex,
        diagnostics: cloneDiagnostics(diagnostics),
        continuation: 'fresh-episode-boundary',
      }
    },
    finalize() {
      if (finalized) return
      agent.finalize()
      finalized = true
    },
  }
  return session
}

export async function runAsteroidsStandalonePPO(
  options: AsteroidsStandalonePPORunOptions
): Promise<AsteroidsStandalonePPOReport> {
  const startedAt = performance.now()
  const modelSeed = options.modelSeed ?? 'asteroids:standalone:model'
  const trainingSeed = options.trainingSeed ?? 'asteroids:standalone:training'
  const validationSeed =
    options.validationSeed ?? 'asteroids:standalone:validation'
  const heldOutSeed = options.heldOutSeed ?? 'asteroids:standalone:held-out'
  const validationEpisodes = options.validationEpisodes ?? 10
  const heldOutEpisodes = options.heldOutEpisodes ?? 30
  const evaluationMaxEpisodeSteps = options.evaluationMaxEpisodeSteps ?? 27_000
  const profile = createAsteroidsPPOResearchProfile({
    totalDecisions: options.totalDecisions,
  })
  const model = createAsteroidsReferenceActorCritic(modelSeed)
  const session = createAsteroidsStandalonePPOSession({
    profile,
    modelSeed,
    trainingSeed,
  })
  const evaluationOptions = {
    seed: validationSeed,
    episodes: validationEpisodes,
    maxEpisodeSteps: evaluationMaxEpisodeSteps,
  }
  const preTrainingValidation = await session.evaluate(evaluationOptions)
  const training = await session.train(options.totalDecisions)
  const postTrainingValidation = await session.evaluate(evaluationOptions)
  const heldOut = await session.evaluate({
    seed: heldOutSeed,
    episodes: heldOutEpisodes,
    maxEpisodeSteps: evaluationMaxEpisodeSteps,
  })
  const checkpoint = session.checkpoint()
  session.finalize()
  return {
    version: ASTEROIDS_STANDALONE_PPO_REPORT_VERSION,
    profile,
    architectureHash: model.architectureHash,
    parameterCount: model.parameterCount,
    seeds: {
      model: modelSeed,
      training: trainingSeed,
      validation: validationSeed,
      heldOut: heldOutSeed,
    },
    preTrainingValidation,
    training,
    postTrainingValidation,
    heldOut,
    diagnostics: cloneDiagnostics(session.diagnostics),
    checkpoint,
    elapsedMs: performance.now() - startedAt,
  }
}

function createEnvironment(
  profile: AsteroidsPPOResearchProfile,
  options: { episodes: number; maxEpisodeSteps: number }
): AsteroidsEnvironment {
  return new AsteroidsEnvironment({
    outputCount: ASTEROIDS_ACTION_COUNT + 1,
    episodes: options.episodes,
    maxEpisodeSteps: options.maxEpisodeSteps,
    frameSkip: profile.frameSkip,
    maxNoops: profile.maxResetNoops,
    stickyActionProbability: profile.stickyActionProbability,
    seed: 'standalone-profile-owned',
    normalizeFitness: false,
    scoreAfterLearning: false,
    observationEncoding: profile.observationEncoding,
  })
}

function createEmptyDiagnostics(
  actionCount: number
): AsteroidsStandalonePPODiagnostics {
  return {
    rollouts: 0,
    transitions: 0,
    optimizerUpdates: 0,
    optimizerSamples: 0,
    acceptedMinibatches: 0,
    rejectedMinibatches: 0,
    actionCounts: new Array<number>(actionCount).fill(0),
    lastUpdate: undefined,
    lastRollout: undefined,
    lastKLRejection: undefined,
  }
}

function cloneDiagnostics(
  diagnostics: AsteroidsStandalonePPODiagnostics
): AsteroidsStandalonePPODiagnostics {
  return structuredClone(diagnostics)
}

function validateCheckpoint(
  checkpoint: AsteroidsStandalonePPOCheckpoint,
  options: AsteroidsStandalonePPOSessionOptions
): void {
  if (checkpoint.version !== ASTEROIDS_STANDALONE_PPO_CHECKPOINT_VERSION) {
    throw new Error(
      `Unsupported standalone PPO checkpoint version ${checkpoint.version}`
    )
  }
  if (
    JSON.stringify(checkpoint.profile) !== JSON.stringify(options.profile) ||
    checkpoint.modelSeed !== options.modelSeed ||
    checkpoint.trainingSeed !== options.trainingSeed ||
    checkpoint.architectureHash !== ASTEROIDS_REFERENCE_ARCHITECTURE_HASH
  ) {
    throw new Error('Standalone PPO checkpoint configuration mismatch')
  }
  if (checkpoint.learner.finalized) {
    throw new Error('Standalone PPO cannot restore a finalized learner')
  }
}

function assertOpen(finalized: boolean): void {
  if (finalized) throw new Error('Standalone PPO session is finalized')
}
