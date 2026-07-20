import type {
  LearnerUpdateMetrics,
  PPOTargetKLEarlyStopMetrics,
} from '@neat-evolution/evaluation-runtime'
import type { TrainableParameterSnapshot } from '@neat-evolution/executor'
import {
  createPPOEvaluationAgent,
  createPPOVectorStepAgent,
  type PPOImportanceSamplingMetrics,
  type PPORolloutAnalysis,
  type PPORolloutMetrics,
  type PPOVectorLearnerState,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { asteroidsDecisionContextStratum } from './AsteroidsDecisionContext.js'
import {
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsEpisodeBatch,
} from './AsteroidsEnvironment.js'
import {
  type AsteroidsPPOResearchProfile,
  createAsteroidsPPOVectorResearchProfile,
  enableAsteroidsContextImportanceSampling,
} from './AsteroidsPPOResearchProfile.js'
import {
  ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
  createAsteroidsReferenceActorCritic,
} from './AsteroidsReferenceActorCritic.js'
import {
  type AsteroidsVectorEnvironmentRestartState,
  AsteroidsVectorTrainingEnvironment,
  type AsteroidsVectorTrainingSummary,
} from './AsteroidsVectorTrainingEnvironment.js'

export const ASTEROIDS_VECTOR_PPO_REPORT_VERSION = 1 as const
export const ASTEROIDS_VECTOR_PPO_CHECKPOINT_VERSION = 1 as const

export interface AsteroidsVectorPPODiagnostics {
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
  lastImportanceSampling?: PPOImportanceSamplingMetrics
}

export interface AsteroidsVectorPPOSession {
  readonly profile: AsteroidsPPOResearchProfile
  readonly decisions: number
  readonly diagnostics: Readonly<AsteroidsVectorPPODiagnostics>
  train(decisions: number): Promise<AsteroidsVectorTrainingSummary>
  evaluate(options: {
    seed: string
    episodes: number
    maxEpisodeSteps: number
  }): Promise<AsteroidsEpisodeBatch>
  checkpoint(): Promise<AsteroidsVectorPPOCheckpoint>
  finalize(): Promise<void>
}

export interface AsteroidsVectorPPOCheckpoint {
  version: typeof ASTEROIDS_VECTOR_PPO_CHECKPOINT_VERSION
  profile: AsteroidsPPOResearchProfile
  modelSeed: string
  trainingSeed: string
  architectureHash: typeof ASTEROIDS_REFERENCE_ARCHITECTURE_HASH
  parameterSnapshot: TrainableParameterSnapshot
  learner: PPOVectorLearnerState
  decisions: number
  diagnostics: AsteroidsVectorPPODiagnostics
  environment?: AsteroidsVectorEnvironmentRestartState
  continuation: 'exact-learner-restart-stream-episodes'
}

export interface AsteroidsVectorPPOSessionOptions {
  profile: AsteroidsPPOResearchProfile
  modelSeed: string
  trainingSeed: string
  checkpoint?: AsteroidsVectorPPOCheckpoint
  /** Diagnostic-only post-GAE observer; excluded from checkpoints. */
  onRolloutAnalysis?(analysis: PPORolloutAnalysis): void
}

export interface AsteroidsVectorPPORunOptions {
  totalDecisions: number
  modelSeed?: string
  trainingSeed?: string
  validationSeed?: string
  heldOutSeed?: string
  validationEpisodes?: number
  heldOutEpisodes?: number
  evaluationMaxEpisodeSteps?: number
  contextSampling?: boolean
}

export interface AsteroidsVectorPPOSnapshotEvaluationOptions {
  profile: AsteroidsPPOResearchProfile
  modelSeed: string
  parameterSnapshot: TrainableParameterSnapshot
  seed: string
  episodes: number
  maxEpisodeSteps: number
}

export interface AsteroidsVectorPPOReport {
  version: typeof ASTEROIDS_VECTOR_PPO_REPORT_VERSION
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
  training: AsteroidsVectorTrainingSummary
  postTrainingValidation: AsteroidsEpisodeBatch
  heldOut: AsteroidsEpisodeBatch
  diagnostics: AsteroidsVectorPPODiagnostics
  elapsedMs: number
}

export function createAsteroidsVectorPPOSession(
  options: AsteroidsVectorPPOSessionOptions
): AsteroidsVectorPPOSession {
  if (options.profile.rollout.streams !== 8) {
    throw new Error('Asteroids vector PPO requires the eight-stream profile')
  }
  validateCheckpoint(options.checkpoint, options)
  const model = createAsteroidsReferenceActorCritic(options.modelSeed)
  if (options.checkpoint != null) {
    model.executor.restoreParameterSnapshot?.(
      options.checkpoint.parameterSnapshot
    )
  }
  const diagnostics = structuredClone(
    options.checkpoint?.diagnostics ??
      createEmptyDiagnostics(ASTEROIDS_ACTION_COUNT)
  )
  const learner = createPPOVectorStepAgent(
    model.executor,
    { streams: options.profile.rollout.streams, ppo: options.profile.ppo },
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
      ...(options.onRolloutAnalysis == null
        ? {}
        : { onRolloutAnalysis: options.onRolloutAnalysis }),
      sampleStratum: asteroidsDecisionContextStratum,
      onImportanceSampling(metrics) {
        diagnostics.lastImportanceSampling = structuredClone(metrics)
      },
    },
    options.checkpoint?.learner
  )
  let environmentPromise:
    | Promise<AsteroidsVectorTrainingEnvironment>
    | undefined
  let environmentRestartState = options.checkpoint?.environment
  let totalDecisions = options.checkpoint?.decisions ?? 0
  let finalized = false

  const getEnvironment = () => {
    environmentPromise ??= AsteroidsVectorTrainingEnvironment.create({
      profile: options.profile,
      seed: options.trainingSeed,
      ...(environmentRestartState == null
        ? {}
        : { restartState: environmentRestartState }),
    })
    return environmentPromise
  }

  return {
    profile: options.profile,
    get decisions() {
      return totalDecisions
    },
    get diagnostics() {
      return diagnostics
    },
    async train(decisions) {
      assertOpen(finalized)
      if (
        !Number.isSafeInteger(decisions) ||
        decisions <= 0 ||
        decisions % options.profile.rollout.batchTransitions !== 0
      ) {
        throw new Error(
          `Asteroids vector training decisions must be divisible by ${options.profile.rollout.batchTransitions}`
        )
      }
      if (totalDecisions + decisions > options.profile.totalDecisions) {
        throw new Error('Asteroids vector training exceeds its profile budget')
      }
      const environment = await getEnvironment()
      const rolloutCount = decisions / options.profile.rollout.batchTransitions
      for (let rollout = 0; rollout < rolloutCount; rollout++) {
        const result = environment.runRollout(learner.streamAgents)
        totalDecisions += result.decisions
      }
      return environment.snapshot()
    },
    async evaluate(evaluationOptions) {
      assertOpen(finalized)
      const environment = createEvaluationEnvironment(options.profile, {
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
    async checkpoint() {
      assertOpen(finalized)
      if (environmentPromise != null) {
        const environment = await environmentPromise
        environmentRestartState = environment.checkpointAndClose(
          learner.streamAgents
        )
        environmentPromise = undefined
      }
      const parameterSnapshot = model.executor.createParameterSnapshot?.()
      if (parameterSnapshot == null) {
        throw new Error('Asteroids vector PPO cannot snapshot parameters')
      }
      return {
        version: ASTEROIDS_VECTOR_PPO_CHECKPOINT_VERSION,
        profile: structuredClone(options.profile),
        modelSeed: options.modelSeed,
        trainingSeed: options.trainingSeed,
        architectureHash: ASTEROIDS_REFERENCE_ARCHITECTURE_HASH,
        parameterSnapshot,
        learner: learner.toJSON(),
        decisions: totalDecisions,
        diagnostics: structuredClone(diagnostics),
        ...(environmentRestartState == null
          ? {}
          : { environment: structuredClone(environmentRestartState) }),
        continuation: 'exact-learner-restart-stream-episodes',
      }
    },
    async finalize() {
      if (finalized) return
      if (environmentPromise != null) {
        const environment = await environmentPromise
        environment.close(learner.streamAgents)
      }
      learner.finalize()
      finalized = true
    },
  }
}

export async function evaluateAsteroidsVectorPPOSnapshot(
  options: AsteroidsVectorPPOSnapshotEvaluationOptions
): Promise<AsteroidsEpisodeBatch> {
  const model = createAsteroidsReferenceActorCritic(options.modelSeed)
  if (model.executor.restoreParameterSnapshot == null) {
    throw new Error('Asteroids vector PPO cannot restore selected parameters')
  }
  model.executor.restoreParameterSnapshot(options.parameterSnapshot)
  const environment = createEvaluationEnvironment(options.profile, {
    episodes: options.episodes,
    maxEpisodeSteps: options.maxEpisodeSteps,
  })
  const evaluationAgent = createPPOEvaluationAgent(
    model.executor.createSnapshot(),
    options.profile.ppo.policy
  )
  try {
    return await environment.runAgent(evaluationAgent, { seed: options.seed })
  } finally {
    evaluationAgent.finalize()
  }
}

function validateCheckpoint(
  checkpoint: AsteroidsVectorPPOCheckpoint | undefined,
  options: AsteroidsVectorPPOSessionOptions
): void {
  if (checkpoint == null) return
  if (checkpoint.version !== ASTEROIDS_VECTOR_PPO_CHECKPOINT_VERSION) {
    throw new Error(`Unsupported Asteroids vector checkpoint version`)
  }
  if (
    JSON.stringify(checkpoint.profile) !== JSON.stringify(options.profile) ||
    checkpoint.modelSeed !== options.modelSeed ||
    checkpoint.trainingSeed !== options.trainingSeed ||
    checkpoint.architectureHash !== ASTEROIDS_REFERENCE_ARCHITECTURE_HASH ||
    checkpoint.continuation !== 'exact-learner-restart-stream-episodes'
  ) {
    throw new Error('Asteroids vector checkpoint configuration mismatch')
  }
  if (checkpoint.learner.finalized) {
    throw new Error('Cannot restore a finalized Asteroids vector learner')
  }
}

export async function runAsteroidsVectorPPO(
  options: AsteroidsVectorPPORunOptions
): Promise<AsteroidsVectorPPOReport> {
  const startedAt = performance.now()
  const modelSeed = options.modelSeed ?? 'asteroids:vector:model'
  const trainingSeed = options.trainingSeed ?? 'asteroids:vector:training'
  const validationSeed = options.validationSeed ?? 'asteroids:vector:validation'
  const heldOutSeed = options.heldOutSeed ?? 'asteroids:vector:held-out'
  const baseProfile = createAsteroidsPPOVectorResearchProfile({
    totalDecisions: options.totalDecisions,
  })
  const profile = options.contextSampling
    ? enableAsteroidsContextImportanceSampling(baseProfile)
    : baseProfile
  const model = createAsteroidsReferenceActorCritic(modelSeed)
  const session = createAsteroidsVectorPPOSession({
    profile,
    modelSeed,
    trainingSeed,
  })
  const evaluationOptions = {
    seed: validationSeed,
    episodes: options.validationEpisodes ?? 10,
    maxEpisodeSteps: options.evaluationMaxEpisodeSteps ?? 27_000,
  }
  try {
    const preTrainingValidation = await session.evaluate(evaluationOptions)
    const training = await session.train(options.totalDecisions)
    const postTrainingValidation = await session.evaluate(evaluationOptions)
    const heldOut = await session.evaluate({
      seed: heldOutSeed,
      episodes: options.heldOutEpisodes ?? 30,
      maxEpisodeSteps: options.evaluationMaxEpisodeSteps ?? 27_000,
    })
    return {
      version: ASTEROIDS_VECTOR_PPO_REPORT_VERSION,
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
      diagnostics: structuredClone(session.diagnostics),
      elapsedMs: performance.now() - startedAt,
    }
  } finally {
    await session.finalize()
  }
}

function createEvaluationEnvironment(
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
    seed: 'vector-profile-owned',
    normalizeFitness: false,
    scoreAfterLearning: false,
    observationEncoding: profile.observationEncoding,
  })
}

function createEmptyDiagnostics(
  actionCount: number
): AsteroidsVectorPPODiagnostics {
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

function assertOpen(finalized: boolean): void {
  if (finalized) throw new Error('Asteroids vector PPO session is finalized')
}
