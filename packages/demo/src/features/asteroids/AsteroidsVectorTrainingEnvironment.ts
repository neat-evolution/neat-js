import type { ALEInterface, ALEModule } from '@farama/ale-wasm'
import type { StepAgent } from '@neat-evolution/rl-core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { AsteroidsDecisionContextClassifier } from './AsteroidsDecisionContext.js'
import {
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_ALE_DIFFICULTY,
  ASTEROIDS_ALE_MODE,
  type AsteroidsEpisodeSeed,
  type AsteroidsStepInfo,
  asteroidsRawRewardToLearningReward,
  summarizeAsteroidsEvents,
} from './AsteroidsEnvironment.js'
import { AsteroidsPolicyObservationEncoder } from './AsteroidsPolicyObservation.js'
import type { AsteroidsPPOResearchProfile } from './AsteroidsPPOResearchProfile.js'
import { decodeAsteroidsRamScene } from './AsteroidsRamScene.js'
import {
  AsteroidsWorldModel,
  type AsteroidsWorldState,
} from './AsteroidsWorldModel.js'
import { disposeALE, loadALEModule } from './loadALE.js'

export interface AsteroidsVectorTrainingSummary {
  streamCount: number
  rolloutCount: number
  decisions: number
  emulatorFrames: number
  rolloutAndUpdateElapsedMs: number
  completedEpisodes: number
  naturalTerminations: number
  aleTruncations: number
  decisionCapTruncations: number
  checkpointRestarts: number
  playerProjectilesFired: number
  attributedTargetHits: number
  wastedPlayerProjectiles: number
  unresolvedPlayerProjectiles: number
  unattributedPositiveReward: number
  episodeSeeds: AsteroidsEpisodeSeed[]
  activeEpisodes: Array<{
    streamIndex: number
    episodeIndex: number
    rawReturn: number
    decisions: number
  }>
}

export interface AsteroidsVectorRolloutResult {
  decisions: number
  emulatorFrames: number
  elapsedMs: number
  summary: AsteroidsVectorTrainingSummary
}

export const ASTEROIDS_VECTOR_ENVIRONMENT_RESTART_STATE_VERSION = 1 as const

export interface AsteroidsVectorEnvironmentRestartState {
  version: typeof ASTEROIDS_VECTOR_ENVIRONMENT_RESTART_STATE_VERSION
  summary: AsteroidsVectorTrainingSummary
  nextEpisodeIndices: number[]
  continuation: 'restart-stream-episodes'
}

/** Eight persistent, lockstep ALE slots owned by the standalone PPO driver. */
export class AsteroidsVectorTrainingEnvironment {
  private readonly slots: AsteroidsTrainingSlot[]
  private readonly summary: AsteroidsVectorTrainingSummary
  private disposed = false

  private constructor(
    module: ALEModule,
    private readonly profile: AsteroidsPPOResearchProfile,
    seed: string,
    maxEpisodeSteps: number,
    restartState?: AsteroidsVectorEnvironmentRestartState
  ) {
    validateRestartState(restartState, profile.rollout.streams)
    this.summary =
      restartState == null
        ? emptySummary(profile.rollout.streams)
        : structuredClone(restartState.summary)
    this.summary.activeEpisodes = []
    const rootRng = createRNG(seed)
    this.slots = Array.from(
      { length: profile.rollout.streams },
      (_, streamIndex) =>
        new AsteroidsTrainingSlot(
          module,
          profile,
          streamIndex,
          rootRng.derive('stream').deriveInt(streamIndex),
          maxEpisodeSteps,
          this.summary,
          restartState?.nextEpisodeIndices[streamIndex] ?? 0
        )
    )
  }

  static async create(options: {
    profile: AsteroidsPPOResearchProfile
    seed: string
    maxEpisodeSteps?: number
    restartState?: AsteroidsVectorEnvironmentRestartState
  }): Promise<AsteroidsVectorTrainingEnvironment> {
    if (options.profile.rollout.streams <= 1) {
      throw new Error('Asteroids vector training requires multiple streams')
    }
    if (options.seed.length === 0) {
      throw new Error('Asteroids vector training seed cannot be empty')
    }
    const maxEpisodeSteps = options.maxEpisodeSteps ?? 27_000
    if (!Number.isSafeInteger(maxEpisodeSteps) || maxEpisodeSteps <= 0) {
      throw new Error('Asteroids vector episode limit must be positive')
    }
    return new AsteroidsVectorTrainingEnvironment(
      await loadALEModule(),
      options.profile,
      options.seed,
      maxEpisodeSteps,
      options.restartState
    )
  }

  runRollout(streamAgents: readonly StepAgent[]): AsteroidsVectorRolloutResult {
    this.assertOpen()
    if (streamAgents.length !== this.slots.length) {
      throw new Error(
        `Asteroids vector environment expected ${this.slots.length} agents`
      )
    }
    const startedAt = performance.now()
    const startingFrames = this.summary.emulatorFrames
    for (
      let decision = 0;
      decision < this.profile.rollout.decisionsPerStream;
      decision++
    ) {
      for (
        let streamIndex = 0;
        streamIndex < this.slots.length;
        streamIndex++
      ) {
        const slot = this.slots[streamIndex]
        const agent = streamAgents[streamIndex]
        if (slot == null || agent == null) {
          throw new Error(`Missing Asteroids vector stream ${streamIndex}`)
        }
        slot.step(agent)
      }
    }
    const decisions =
      this.profile.rollout.streams * this.profile.rollout.decisionsPerStream
    const elapsedMs = performance.now() - startedAt
    this.summary.decisions += decisions
    this.summary.rolloutCount++
    this.summary.rolloutAndUpdateElapsedMs += elapsedMs
    return {
      decisions,
      emulatorFrames: this.summary.emulatorFrames - startingFrames,
      elapsedMs,
      summary: this.snapshot(),
    }
  }

  snapshot(): AsteroidsVectorTrainingSummary {
    const summary = structuredClone(this.summary)
    summary.activeEpisodes = this.slots.flatMap((slot) => {
      const active = slot.snapshotActive()
      return active == null ? [] : [active]
    })
    return summary
  }

  close(streamAgents: readonly StepAgent[]): void {
    this.closeWithReason(streamAgents, 'decision-cap')
  }

  private closeWithReason(
    streamAgents: readonly StepAgent[],
    reason: 'decision-cap' | 'checkpoint-restart'
  ): void {
    if (this.disposed) return
    for (let index = 0; index < this.slots.length; index++) {
      const slot = this.slots[index]
      const agent = streamAgents[index]
      if (slot != null && agent != null) slot.close(agent, reason)
    }
    this.disposed = true
  }

  checkpointAndClose(
    streamAgents: readonly StepAgent[]
  ): AsteroidsVectorEnvironmentRestartState {
    this.closeWithReason(streamAgents, 'checkpoint-restart')
    const summary = this.snapshot()
    summary.activeEpisodes = []
    return {
      version: ASTEROIDS_VECTOR_ENVIRONMENT_RESTART_STATE_VERSION,
      summary,
      nextEpisodeIndices: this.slots.map((slot) => slot.nextEpisodeIndex()),
      continuation: 'restart-stream-episodes',
    }
  }

  private assertOpen(): void {
    if (this.disposed) {
      throw new Error('Asteroids vector training environment is closed')
    }
  }
}

class AsteroidsTrainingSlot {
  private ale: ALEInterface | undefined
  private actions: number[] = []
  private worldModel = new AsteroidsWorldModel()
  private contextClassifier = new AsteroidsDecisionContextClassifier()
  private worldState: AsteroidsWorldState | undefined
  private encoder: AsteroidsPolicyObservationEncoder
  private observation = new Float64Array(0)
  private episodeRng: RNG | undefined
  private episodeIndex = 0
  private episodeReturn = 0
  private episodeSteps = 0
  private noopCount = 0
  private previousAction = 0
  private active = false

  constructor(
    private readonly module: ALEModule,
    private readonly profile: AsteroidsPPOResearchProfile,
    private readonly streamIndex: number,
    private readonly rng: RNG,
    private readonly maxEpisodeSteps: number,
    private readonly summary: AsteroidsVectorTrainingSummary,
    initialEpisodeIndex: number
  ) {
    this.episodeIndex = initialEpisodeIndex
    this.encoder = new AsteroidsPolicyObservationEncoder(
      profile.observationEncoding
    )
  }

  step(agent: StepAgent): void {
    if (!this.active) this.startEpisode(agent)
    const ale = this.requireALE()
    const episodeRng = this.requireEpisodeRng()
    const worldState = this.requireWorldState()
    const decisionContext = this.contextClassifier.classify({
      state: worldState,
      observation: this.observation,
      decisionIndex: this.episodeSteps,
    })
    const actionValues = agent.act(this.observation)
    const selectedActionIndex = argmax(actionValues, ASTEROIDS_ACTION_COUNT)
    const selectedAction = this.actions[selectedActionIndex]
    if (selectedAction == null) {
      throw new Error('Asteroids vector action is missing')
    }
    const action =
      episodeRng.derive('sticky-actions').deriveInt(this.episodeSteps).gen() <
      this.profile.stickyActionProbability
        ? this.previousAction
        : selectedAction
    this.previousAction = action
    let rawReward = 0
    const events = []
    let worldStep: ReturnType<AsteroidsWorldModel['observe']> | undefined
    for (
      let heldFrame = 0;
      heldFrame < this.profile.frameSkip &&
      !ale.gameOver() &&
      !ale.gameTruncated();
      heldFrame++
    ) {
      const frameReward = ale.act(action)
      this.summary.emulatorFrames++
      rawReward += frameReward
      worldStep = this.worldModel.observe({
        scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
        emulatorFrame: ale.getFrameNumber(),
        decisionIndex: this.episodeSteps,
        rawReward: frameReward,
        lives: ale.lives(),
      })
      events.push(...worldStep.events)
    }
    worldStep ??= this.worldModel.observe({
      scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
      emulatorFrame: ale.getFrameNumber(),
      decisionIndex: this.episodeSteps,
      rawReward: 0,
      lives: ale.lives(),
    })
    const nextObservation = this.encoder.encode(worldStep.state)
    const terminated = ale.gameOver()
    const aleTruncated = ale.gameTruncated()
    const decisionCapTruncated =
      !terminated &&
      !aleTruncated &&
      this.episodeSteps + 1 >= this.maxEpisodeSteps
    const truncated = aleTruncated || decisionCapTruncated
    if (terminated || truncated) {
      events.push(...this.worldModel.finish(ale.getFrameNumber()))
    }
    const attribution = summarizeAsteroidsEvents(events)
    agent.completeStep({
      reward: asteroidsRawRewardToLearningReward(rawReward),
      nextState: nextObservation,
      terminated,
      truncated,
      info: {
        rawReward,
        lives: ale.lives(),
        events,
        attribution,
        decisionContext,
        decisionTrace: {
          streamIndex: this.streamIndex,
          episodeIndex: this.episodeIndex,
          decisionIndex: this.episodeSteps,
          selectedActionIndex,
          selectedAction,
          appliedAction: action,
        },
        ...(truncated
          ? {
              truncationReason: aleTruncated
                ? ('ale' as const)
                : ('decision-cap' as const),
            }
          : {}),
      } satisfies AsteroidsStepInfo,
    })
    this.episodeReturn += rawReward
    this.episodeSteps++
    this.observation = Float64Array.from(nextObservation)
    this.worldState = worldStep.state
    this.summary.playerProjectilesFired += attribution.firedProjectileIds.length
    this.summary.attributedTargetHits += attribution.hitProjectileIds.length
    this.summary.wastedPlayerProjectiles +=
      attribution.wastedProjectileIds.length
    this.summary.unresolvedPlayerProjectiles +=
      attribution.unresolvedProjectileIds.length
    this.summary.unattributedPositiveReward +=
      attribution.unattributedPositiveReward
    if (terminated || truncated) {
      this.finishEpisode(
        agent,
        terminated
          ? 'game-over'
          : aleTruncated
            ? 'ale-truncated'
            : 'decision-cap'
      )
    }
  }

  close(agent: StepAgent, reason: 'decision-cap' | 'checkpoint-restart'): void {
    if (this.active) {
      const ale = this.requireALE()
      const attribution = summarizeAsteroidsEvents(
        this.worldModel.finish(ale.getFrameNumber())
      )
      this.summary.unresolvedPlayerProjectiles +=
        attribution.unresolvedProjectileIds.length
      this.finishEpisode(agent, reason)
    } else if (this.ale != null) {
      disposeALE(this.ale)
      this.ale = undefined
    }
  }

  snapshotActive():
    | {
        streamIndex: number
        episodeIndex: number
        rawReturn: number
        decisions: number
      }
    | undefined {
    if (!this.active) return undefined
    return {
      streamIndex: this.streamIndex,
      episodeIndex: this.episodeIndex,
      rawReturn: this.episodeReturn,
      decisions: this.episodeSteps,
    }
  }

  nextEpisodeIndex(): number {
    return this.episodeIndex
  }

  private startEpisode(agent: StepAgent): void {
    const episodeRng = this.rng.derive('episodes').deriveInt(this.episodeIndex)
    const aleSeed = episodeRng.derive('ale').genIntRange(0, 0x7fffffff)
    const ale = new this.module.ALEInterface()
    ale.setInt('random_seed', aleSeed)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', true)
    withoutConsoleNoise(() => ale.loadROM('/roms/asteroids.bin'))
    ale.setMode(ASTEROIDS_ALE_MODE)
    ale.setDifficulty(ASTEROIDS_ALE_DIFFICULTY)
    ale.resetGame()
    this.ale = ale
    this.actions = ale.getMinimalActionSet()
    if (this.actions.length !== ASTEROIDS_ACTION_COUNT) {
      throw new Error(
        `Asteroids vector expected ${ASTEROIDS_ACTION_COUNT} actions`
      )
    }
    this.worldModel = new AsteroidsWorldModel()
    this.contextClassifier = new AsteroidsDecisionContextClassifier()
    this.encoder = new AsteroidsPolicyObservationEncoder(
      this.profile.observationEncoding
    )
    let worldStep = this.worldModel.observe({
      scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
      emulatorFrame: ale.getFrameNumber(),
      decisionIndex: -1,
      rawReward: 0,
      lives: ale.lives(),
    })
    this.noopCount = episodeRng
      .derive('initial-noops')
      .genIntRange(0, this.profile.maxResetNoops + 1)
    for (let noop = 0; noop < this.noopCount && !ale.gameOver(); noop++) {
      for (
        let frame = 0;
        frame < this.profile.frameSkip && !ale.gameOver();
        frame++
      ) {
        const rawReward = ale.act(0)
        this.summary.emulatorFrames++
        worldStep = this.worldModel.observe({
          scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
          emulatorFrame: ale.getFrameNumber(),
          decisionIndex: -1,
          rawReward,
          lives: ale.lives(),
        })
      }
    }
    if (ale.gameOver()) {
      ale.resetGame()
      this.worldModel.reset()
      worldStep = this.worldModel.observe({
        scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
        emulatorFrame: ale.getFrameNumber(),
        decisionIndex: -1,
        rawReward: 0,
        lives: ale.lives(),
      })
    }
    this.observation = Float64Array.from(this.encoder.encode(worldStep.state))
    this.worldState = worldStep.state
    this.episodeRng = episodeRng
    this.episodeReturn = 0
    this.episodeSteps = 0
    this.previousAction = 0
    this.active = true
    agent.startEpisode({
      episodeIndex:
        this.streamIndex + this.profile.rollout.streams * this.episodeIndex,
      type: 'ALE/Asteroids-v5',
      phase: 'vector-training',
      metadata: {
        streamIndex: this.streamIndex,
        frameSkip: this.profile.frameSkip,
        observation: this.profile.observationEncoding,
      },
    })
  }

  private finishEpisode(
    agent: StepAgent,
    reason: AsteroidsEpisodeSeed['terminalReason']
  ): void {
    const ale = this.requireALE()
    agent.endEpisode({
      fitness: this.episodeReturn,
      episodeReturn: this.episodeReturn,
      totalSteps: this.episodeSteps,
      terminated: reason === 'game-over',
      truncated: reason !== 'game-over',
      metadata: { streamIndex: this.streamIndex, lives: ale.lives() },
    })
    const episodeRng = this.requireEpisodeRng()
    this.summary.episodeSeeds.push({
      episodeSeed: episodeRng.toSeed(),
      aleSeed: episodeRng.derive('ale').genIntRange(0, 0x7fffffff),
      noopCount: this.noopCount,
      rawReturn: this.episodeReturn,
      decisions: this.episodeSteps,
      emulatorFrames: ale.getFrameNumber(),
      terminalReason: reason,
    })
    this.summary.completedEpisodes++
    if (reason === 'game-over') this.summary.naturalTerminations++
    else if (reason === 'ale-truncated') this.summary.aleTruncations++
    else if (reason === 'decision-cap') this.summary.decisionCapTruncations++
    else this.summary.checkpointRestarts++
    disposeALE(ale)
    this.ale = undefined
    this.episodeRng = undefined
    this.worldState = undefined
    this.active = false
    this.episodeIndex++
  }

  private requireALE(): ALEInterface {
    if (this.ale == null) throw new Error('Asteroids vector ALE is missing')
    return this.ale
  }

  private requireEpisodeRng(): RNG {
    if (this.episodeRng == null) {
      throw new Error('Asteroids vector episode RNG is missing')
    }
    return this.episodeRng
  }

  private requireWorldState(): AsteroidsWorldState {
    if (this.worldState == null) {
      throw new Error('Asteroids vector world state is missing')
    }
    return this.worldState
  }
}

function emptySummary(streamCount: number): AsteroidsVectorTrainingSummary {
  return {
    streamCount,
    rolloutCount: 0,
    decisions: 0,
    emulatorFrames: 0,
    rolloutAndUpdateElapsedMs: 0,
    completedEpisodes: 0,
    naturalTerminations: 0,
    aleTruncations: 0,
    decisionCapTruncations: 0,
    checkpointRestarts: 0,
    playerProjectilesFired: 0,
    attributedTargetHits: 0,
    wastedPlayerProjectiles: 0,
    unresolvedPlayerProjectiles: 0,
    unattributedPositiveReward: 0,
    episodeSeeds: [],
    activeEpisodes: [],
  }
}

function argmax(values: Float64Array, count: number): number {
  if (values.length < count) {
    throw new Error(`Asteroids vector expected at least ${count} outputs`)
  }
  let bestIndex = 0
  let bestValue = values[0] as number
  for (let index = 1; index < count; index++) {
    const value = values[index] as number
    if (value > bestValue) {
      bestValue = value
      bestIndex = index
    }
  }
  return bestIndex
}

function withoutConsoleNoise(callback: () => void): void {
  const log = console.log
  const error = console.error
  console.log = () => {}
  console.error = () => {}
  try {
    callback()
  } finally {
    console.log = log
    console.error = error
  }
}

function validateRestartState(
  state: AsteroidsVectorEnvironmentRestartState | undefined,
  streamCount: number
): void {
  if (state == null) return
  if (
    state.version !== ASTEROIDS_VECTOR_ENVIRONMENT_RESTART_STATE_VERSION ||
    state.continuation !== 'restart-stream-episodes' ||
    state.summary.streamCount !== streamCount ||
    state.nextEpisodeIndices.length !== streamCount ||
    state.nextEpisodeIndices.some(
      (index) => !Number.isSafeInteger(index) || index < 0
    )
  ) {
    throw new Error('Asteroids vector environment restart state is invalid')
  }
}
