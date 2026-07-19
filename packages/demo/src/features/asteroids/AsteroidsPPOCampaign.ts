import { createHash } from 'node:crypto'
import { arch, cpus, platform, release, totalmem } from 'node:os'
import type { AsteroidsEpisodeBatch } from './AsteroidsEnvironment.js'
import {
  ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET,
  createAsteroidsPPOVectorResearchProfile,
} from './AsteroidsPPOResearchProfile.js'
import {
  type AsteroidsVectorPPOCheckpoint,
  type AsteroidsVectorPPODiagnostics,
  createAsteroidsVectorPPOSession,
} from './AsteroidsVectorPPO.js'
import type { AsteroidsVectorTrainingSummary } from './AsteroidsVectorTrainingEnvironment.js'

export const ASTEROIDS_PPO_CAMPAIGN_VERSION = 1 as const
export const ASTEROIDS_PPO_CAMPAIGN_CHECKPOINT_VERSION = 1 as const
export const ASTEROIDS_PPO_VALIDATION_INTERVAL = 102_400

export type AsteroidsPPOCampaignPhase = 'smoke' | 'development' | 'confirmation'

export interface AsteroidsPPOCampaignValidation {
  decisions: number
  emulatorFrames: number
  elapsedMs: number
  evaluationElapsedMs: number
  result: AsteroidsEpisodeBatch
}

export interface AsteroidsPPOCampaignProgress {
  runSeed: string
  decisions: number
  totalDecisions: number
  emulatorFrames: number
  fractionComplete: number
  elapsedMs: number
  estimatedRemainingMs: number
  decisionsPerSecond: number
  heapUsedBytes: number
  optimizerUpdates: number
}

export interface AsteroidsPPOCampaignCheckpoint {
  version: typeof ASTEROIDS_PPO_CAMPAIGN_CHECKPOINT_VERSION
  campaignId: string
  phase: AsteroidsPPOCampaignPhase
  runSeed: string
  configurationHash: string
  totalDecisions: number
  validationIntervalDecisions: number
  validationEpisodes: number
  heldOutEpisodes: number
  evaluationMaxEpisodeSteps: number
  elapsedMs: number
  trainingElapsedMs: number
  evaluationElapsedMs: number
  checkpointElapsedMs: number
  validations: AsteroidsPPOCampaignValidation[]
  session: AsteroidsVectorPPOCheckpoint
}

export interface AsteroidsPPOCampaignRunOptions {
  campaignId: string
  phase: AsteroidsPPOCampaignPhase
  runSeed: string
  totalDecisions?: number
  validationIntervalDecisions?: number
  validationEpisodes?: number
  heldOutEpisodes?: number
  evaluationMaxEpisodeSteps?: number
  frozenConfigurationHash?: string
  resume?: AsteroidsPPOCampaignCheckpoint
  onProgress?(progress: AsteroidsPPOCampaignProgress): void | Promise<void>
  onCheckpoint?(
    checkpoint: AsteroidsPPOCampaignCheckpoint
  ): void | Promise<void>
}

export interface AsteroidsPPOCampaignRunReport {
  version: typeof ASTEROIDS_PPO_CAMPAIGN_VERSION
  campaignId: string
  phase: AsteroidsPPOCampaignPhase
  runSeed: string
  configurationHash: string
  profileName: string
  architectureHash: string
  seeds: {
    model: string
    training: string
    validation: string
    heldOut: string
  }
  hardware: AsteroidsPPOHardwareMetadata
  validations: AsteroidsPPOCampaignValidation[]
  heldOut: AsteroidsEpisodeBatch
  training: AsteroidsVectorTrainingSummary | undefined
  diagnostics: AsteroidsVectorPPODiagnostics
  finalCheckpoint: AsteroidsPPOCampaignCheckpoint
  elapsedMs: number
  trainingElapsedMs: number
  evaluationElapsedMs: number
  checkpointElapsedMs: number
}

export interface AsteroidsPPOHardwareMetadata {
  platform: string
  release: string
  architecture: string
  logicalCpuCount: number
  cpuModel: string
  totalMemoryBytes: number
  nodeVersion: string
}

export function asteroidsPPOCampaignSeeds(
  phase: AsteroidsPPOCampaignPhase
): string[] {
  const count = phase === 'smoke' ? 1 : phase === 'development' ? 5 : 20
  return Array.from(
    { length: count },
    (_, index) => `${phase}-${String(index).padStart(2, '0')}`
  )
}

export async function runAsteroidsPPOCampaignRun(
  options: AsteroidsPPOCampaignRunOptions
): Promise<AsteroidsPPOCampaignRunReport> {
  const resolved = resolveCampaignOptions(options)
  const profile = createAsteroidsPPOVectorResearchProfile({
    totalDecisions: resolved.totalDecisions,
  })
  const configurationHash = campaignConfigurationHash({
    profile,
    validationIntervalDecisions: resolved.validationIntervalDecisions,
    validationEpisodes: resolved.validationEpisodes,
    heldOutEpisodes: resolved.heldOutEpisodes,
    evaluationMaxEpisodeSteps: resolved.evaluationMaxEpisodeSteps,
  })
  if (
    options.phase === 'confirmation' &&
    options.frozenConfigurationHash !== configurationHash
  ) {
    throw new Error(
      `Confirmation campaign requires frozen configuration hash ${configurationHash}`
    )
  }
  validateCampaignCheckpoint(
    options.resume,
    resolved,
    configurationHash,
    options
  )
  const seeds = campaignRunSeeds(options.campaignId, options.runSeed)
  const session = createAsteroidsVectorPPOSession({
    profile,
    modelSeed: seeds.model,
    trainingSeed: seeds.training,
    ...(options.resume == null ? {} : { checkpoint: options.resume.session }),
  })
  const startedAt = performance.now()
  const priorElapsedMs = options.resume?.elapsedMs ?? 0
  let trainingElapsedMs = options.resume?.trainingElapsedMs ?? 0
  let evaluationElapsedMs = options.resume?.evaluationElapsedMs ?? 0
  let checkpointElapsedMs = options.resume?.checkpointElapsedMs ?? 0
  const validations = structuredClone(options.resume?.validations ?? [])
  let latestCheckpoint = options.resume
  let latestTraining = options.resume?.session.environment?.summary

  const elapsed = () => priorElapsedMs + performance.now() - startedAt
  const evaluateValidation = async (): Promise<void> => {
    const evaluationStartedAt = performance.now()
    const result = await session.evaluate({
      seed: seeds.validation,
      episodes: resolved.validationEpisodes,
      maxEpisodeSteps: resolved.evaluationMaxEpisodeSteps,
    })
    const duration = performance.now() - evaluationStartedAt
    evaluationElapsedMs += duration
    validations.push({
      decisions: session.decisions,
      emulatorFrames:
        latestTraining?.emulatorFrames ??
        options.resume?.session.environment?.summary.emulatorFrames ??
        0,
      elapsedMs: elapsed(),
      evaluationElapsedMs: duration,
      result,
    })
  }

  try {
    if (validations.length === 0) await evaluateValidation()
    while (session.decisions < resolved.totalDecisions) {
      const remaining = resolved.totalDecisions - session.decisions
      const intervalRemainder =
        resolved.validationIntervalDecisions -
        (session.decisions % resolved.validationIntervalDecisions)
      const chunk = Math.min(remaining, intervalRemainder)
      const trainingStartedAt = performance.now()
      latestTraining = await session.train(chunk)
      trainingElapsedMs += performance.now() - trainingStartedAt
      await evaluateValidation()

      const checkpointStartedAt = performance.now()
      const sessionCheckpoint = await session.checkpoint()
      checkpointElapsedMs += performance.now() - checkpointStartedAt
      latestTraining = sessionCheckpoint.environment?.summary ?? latestTraining
      latestCheckpoint = {
        version: ASTEROIDS_PPO_CAMPAIGN_CHECKPOINT_VERSION,
        campaignId: options.campaignId,
        phase: options.phase,
        runSeed: options.runSeed,
        configurationHash,
        totalDecisions: resolved.totalDecisions,
        validationIntervalDecisions: resolved.validationIntervalDecisions,
        validationEpisodes: resolved.validationEpisodes,
        heldOutEpisodes: resolved.heldOutEpisodes,
        evaluationMaxEpisodeSteps: resolved.evaluationMaxEpisodeSteps,
        elapsedMs: elapsed(),
        trainingElapsedMs,
        evaluationElapsedMs,
        checkpointElapsedMs,
        validations: structuredClone(validations),
        session: sessionCheckpoint,
      }
      const persistenceStartedAt = performance.now()
      await options.onCheckpoint?.(structuredClone(latestCheckpoint))
      checkpointElapsedMs += performance.now() - persistenceStartedAt
      latestCheckpoint.checkpointElapsedMs = checkpointElapsedMs
      await options.onProgress?.(
        createProgress(
          options.runSeed,
          resolved.totalDecisions,
          elapsed(),
          sessionCheckpoint
        )
      )
    }

    if (latestCheckpoint == null) {
      const sessionCheckpoint = await session.checkpoint()
      latestCheckpoint = {
        version: ASTEROIDS_PPO_CAMPAIGN_CHECKPOINT_VERSION,
        campaignId: options.campaignId,
        phase: options.phase,
        runSeed: options.runSeed,
        configurationHash,
        totalDecisions: resolved.totalDecisions,
        validationIntervalDecisions: resolved.validationIntervalDecisions,
        validationEpisodes: resolved.validationEpisodes,
        heldOutEpisodes: resolved.heldOutEpisodes,
        evaluationMaxEpisodeSteps: resolved.evaluationMaxEpisodeSteps,
        elapsedMs: elapsed(),
        trainingElapsedMs,
        evaluationElapsedMs,
        checkpointElapsedMs,
        validations: structuredClone(validations),
        session: sessionCheckpoint,
      }
    }
    const heldOutStartedAt = performance.now()
    const heldOut = await session.evaluate({
      seed: seeds.heldOut,
      episodes: resolved.heldOutEpisodes,
      maxEpisodeSteps: resolved.evaluationMaxEpisodeSteps,
    })
    evaluationElapsedMs += performance.now() - heldOutStartedAt
    return {
      version: ASTEROIDS_PPO_CAMPAIGN_VERSION,
      campaignId: options.campaignId,
      phase: options.phase,
      runSeed: options.runSeed,
      configurationHash,
      profileName: profile.name,
      architectureHash: latestCheckpoint.session.architectureHash,
      seeds,
      hardware: hardwareMetadata(),
      validations,
      heldOut,
      training: latestTraining,
      diagnostics: structuredClone(session.diagnostics),
      finalCheckpoint: latestCheckpoint,
      elapsedMs: elapsed(),
      trainingElapsedMs,
      evaluationElapsedMs,
      checkpointElapsedMs,
    }
  } finally {
    await session.finalize()
  }
}

function resolveCampaignOptions(options: AsteroidsPPOCampaignRunOptions) {
  if (options.campaignId.length === 0 || options.runSeed.length === 0) {
    throw new Error('Asteroids campaign and run seed cannot be empty')
  }
  const totalDecisions =
    options.totalDecisions ??
    (options.phase === 'smoke'
      ? 2_048
      : ASTEROIDS_PPO_VECTOR_FULL_DECISION_BUDGET)
  const validationIntervalDecisions =
    options.validationIntervalDecisions ??
    (options.phase === 'smoke' ? 1_024 : ASTEROIDS_PPO_VALIDATION_INTERVAL)
  const validationEpisodes =
    options.validationEpisodes ?? (options.phase === 'smoke' ? 1 : 10)
  const heldOutEpisodes =
    options.heldOutEpisodes ?? (options.phase === 'smoke' ? 1 : 30)
  const evaluationMaxEpisodeSteps =
    options.evaluationMaxEpisodeSteps ??
    (options.phase === 'smoke' ? 64 : 27_000)
  if (
    validationIntervalDecisions <= 0 ||
    validationIntervalDecisions % 1_024 !== 0
  ) {
    throw new Error(
      'Asteroids validation interval must be a positive multiple of 1,024'
    )
  }
  for (const [label, value] of [
    ['validation episodes', validationEpisodes],
    ['held-out episodes', heldOutEpisodes],
    ['evaluation steps', evaluationMaxEpisodeSteps],
  ] as const) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`Asteroids ${label} must be positive`)
    }
  }
  return {
    totalDecisions,
    validationIntervalDecisions,
    validationEpisodes,
    heldOutEpisodes,
    evaluationMaxEpisodeSteps,
  }
}

function campaignRunSeeds(campaignId: string, runSeed: string) {
  const root = `${campaignId}:${runSeed}`
  return {
    model: `${root}:model`,
    training: `${root}:training`,
    validation: `${campaignId}:validation`,
    heldOut: `${campaignId}:held-out`,
  }
}

function campaignConfigurationHash(value: unknown): string {
  return `sha256:${createHash('sha256')
    .update(JSON.stringify(value))
    .digest('hex')}`
}

function validateCampaignCheckpoint(
  checkpoint: AsteroidsPPOCampaignCheckpoint | undefined,
  resolved: ReturnType<typeof resolveCampaignOptions>,
  configurationHash: string,
  options: Pick<
    AsteroidsPPOCampaignRunOptions,
    'campaignId' | 'phase' | 'runSeed'
  >
): void {
  if (checkpoint == null) return
  if (
    checkpoint.version !== ASTEROIDS_PPO_CAMPAIGN_CHECKPOINT_VERSION ||
    checkpoint.campaignId !== options.campaignId ||
    checkpoint.phase !== options.phase ||
    checkpoint.runSeed !== options.runSeed ||
    checkpoint.configurationHash !== configurationHash ||
    checkpoint.totalDecisions !== resolved.totalDecisions ||
    checkpoint.validationIntervalDecisions !==
      resolved.validationIntervalDecisions ||
    checkpoint.validationEpisodes !== resolved.validationEpisodes ||
    checkpoint.heldOutEpisodes !== resolved.heldOutEpisodes ||
    checkpoint.evaluationMaxEpisodeSteps !== resolved.evaluationMaxEpisodeSteps
  ) {
    throw new Error('Asteroids campaign checkpoint configuration mismatch')
  }
}

function createProgress(
  runSeed: string,
  totalDecisions: number,
  elapsedMs: number,
  checkpoint: AsteroidsVectorPPOCheckpoint
): AsteroidsPPOCampaignProgress {
  const decisions = checkpoint.decisions
  const fractionComplete = decisions / totalDecisions
  const decisionsPerSecond =
    elapsedMs <= 0 ? 0 : decisions / (elapsedMs / 1_000)
  const estimatedRemainingMs =
    decisionsPerSecond <= 0
      ? Number.POSITIVE_INFINITY
      : ((totalDecisions - decisions) / decisionsPerSecond) * 1_000
  return {
    runSeed,
    decisions,
    totalDecisions,
    emulatorFrames: checkpoint.environment?.summary.emulatorFrames ?? 0,
    fractionComplete,
    elapsedMs,
    estimatedRemainingMs,
    decisionsPerSecond,
    heapUsedBytes: process.memoryUsage().heapUsed,
    optimizerUpdates: checkpoint.diagnostics.optimizerUpdates,
  }
}

function hardwareMetadata(): AsteroidsPPOHardwareMetadata {
  const cpuList = cpus()
  return {
    platform: platform(),
    release: release(),
    architecture: arch(),
    logicalCpuCount: cpuList.length,
    cpuModel: cpuList[0]?.model ?? 'unknown',
    totalMemoryBytes: totalmem(),
    nodeVersion: process.versions.node,
  }
}
