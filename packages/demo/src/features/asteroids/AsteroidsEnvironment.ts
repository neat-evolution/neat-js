import type { ALEInterface, ALEModule } from '@farama/ale-wasm'
import type {
  Environment,
  EnvironmentDescription,
} from '@neat-evolution/environment'
import {
  type EnvironmentRuntimeOptions,
  finalizeLearningEvaluation,
  type PartialEvaluationContext,
} from '@neat-evolution/evaluation-runtime'
import {
  isTrainableExecutor,
  type StaticExecutor,
} from '@neat-evolution/executor'
import {
  computePolicyKLDivergence,
  createFrozenStepAgent,
  createVanillaStepAgent,
  type StepAgent,
  type StepAgentFactory,
  type StepAgentFactoryOptions,
} from '@neat-evolution/rl-core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import {
  assessAsteroidsActorRepresentation,
  hasAsteroidsActorCriticOptimizationMetrics,
} from './AsteroidsActorDiagnostics.js'
import {
  type AsteroidsDecisionContext,
  AsteroidsDecisionContextClassifier,
} from './AsteroidsDecisionContext.js'
import {
  ASTEROIDS_DEFAULT_POLICY_ENCODING,
  ASTEROIDS_POLICY_ENCODINGS,
  ASTEROIDS_POLICY_INPUT_COUNT,
  type AsteroidsPolicyEncoding,
  AsteroidsPolicyObservationEncoder,
  asteroidsPolicyInputCount,
} from './AsteroidsPolicyObservation.js'
import {
  ASTEROIDS_RAM_SIZE,
  ASTEROIDS_SCENE_INPUT_COUNT,
  decodeAsteroidsRamScene,
} from './AsteroidsRamScene.js'
import {
  type AsteroidsEvent,
  AsteroidsWorldModel,
} from './AsteroidsWorldModel.js'
import { disposeALE, loadALEModule } from './loadALE.js'

export const ASTEROIDS_ACTION_COUNT = 14
export const ASTEROIDS_ALE_MODE = 0
export const ASTEROIDS_ALE_DIFFICULTY = 0
export {
  ASTEROIDS_POLICY_INPUT_COUNT,
  ASTEROIDS_RAM_SIZE,
  ASTEROIDS_SCENE_INPUT_COUNT,
}

/** Practical 4,096-decision development-profile score scale. */
export const ASTEROIDS_FITNESS_NORMALIZER_SCORE = 10_000
/** A demanding development-profile score just below normalized saturation. */
export const ASTEROIDS_ACHIEVEMENT_SCORE = 9_500
/** Preserve native point ratios while keeping PPO value targets manageable. */
export const ASTEROIDS_LEARNING_REWARD_SCALE = 100
/** ALE's conventional 108,000-frame evaluation cap at frame skip four. */
export const ASTEROIDS_STANDARD_MAX_DECISION_STEPS = 27_000
const REDEVELOPMENT_POLICY_PROBE_LIMIT = 256

export function asteroidsReturnToFitness(
  meanReturn: number,
  normalizerScore = ASTEROIDS_FITNESS_NORMALIZER_SCORE
): number {
  if (!Number.isFinite(normalizerScore) || normalizerScore <= 0) {
    throw new Error('Asteroids fitness normalizer must be positive and finite')
  }
  return Math.min(1, Math.max(0, meanReturn) / normalizerScore)
}

export function asteroidsFitnessToReturn(
  fitness: number,
  normalizerScore = ASTEROIDS_FITNESS_NORMALIZER_SCORE
): number {
  if (!Number.isFinite(normalizerScore) || normalizerScore <= 0) {
    throw new Error('Asteroids fitness normalizer must be positive and finite')
  }
  return Math.min(1, Math.max(0, fitness)) * normalizerScore
}

export function asteroidsRawRewardToLearningReward(rawReward: number): number {
  return rawReward / ASTEROIDS_LEARNING_REWARD_SCALE
}

export interface AsteroidsFactoryOptions {
  outputCount?: number
  episodes?: number
  maxEpisodeSteps?: number
  frameSkip?: number
  maxNoops?: number
  stickyActionProbability?: number
  seed?: string
  normalizeFitness?: boolean
  fitnessNormalizerScore?: number
  scoreAfterLearning?: boolean
  observationEncoding?: AsteroidsPolicyEncoding
}

export interface AsteroidsEnvironmentOptions {
  outputCount: number
  episodes: number
  maxEpisodeSteps: number
  frameSkip: number
  maxNoops: number
  stickyActionProbability: number
  seed: string
  normalizeFitness: boolean
  fitnessNormalizerScore: number
  scoreAfterLearning: boolean
  observationEncoding: AsteroidsPolicyEncoding
}

const DEFAULT_OPTIONS: AsteroidsEnvironmentOptions = {
  outputCount: ASTEROIDS_ACTION_COUNT,
  episodes: 1,
  maxEpisodeSteps: 512,
  frameSkip: 4,
  maxNoops: 30,
  stickyActionProbability: 0.25,
  seed: 'demo:asteroids',
  normalizeFitness: true,
  fitnessNormalizerScore: ASTEROIDS_FITNESS_NORMALIZER_SCORE,
  scoreAfterLearning: false,
  observationEncoding: ASTEROIDS_DEFAULT_POLICY_ENCODING,
}

export class AsteroidsEnvironment
  implements Environment<AsteroidsFactoryOptions>
{
  public readonly description: EnvironmentDescription
  public readonly isAsync = true
  public readonly options: Readonly<AsteroidsEnvironmentOptions>
  private readonly runtimeOptions:
    | EnvironmentRuntimeOptions<StepAgentFactory, StepAgentFactoryOptions>
    | undefined

  constructor(
    options: AsteroidsFactoryOptions = {},
    runtimeOptions?: EnvironmentRuntimeOptions
  ) {
    const resolved: AsteroidsEnvironmentOptions = {
      outputCount: options.outputCount ?? DEFAULT_OPTIONS.outputCount,
      episodes: options.episodes ?? DEFAULT_OPTIONS.episodes,
      maxEpisodeSteps:
        options.maxEpisodeSteps ?? DEFAULT_OPTIONS.maxEpisodeSteps,
      frameSkip: options.frameSkip ?? DEFAULT_OPTIONS.frameSkip,
      maxNoops: options.maxNoops ?? DEFAULT_OPTIONS.maxNoops,
      stickyActionProbability:
        options.stickyActionProbability ??
        DEFAULT_OPTIONS.stickyActionProbability,
      seed: options.seed ?? DEFAULT_OPTIONS.seed,
      normalizeFitness:
        options.normalizeFitness ?? DEFAULT_OPTIONS.normalizeFitness,
      fitnessNormalizerScore:
        options.fitnessNormalizerScore ??
        DEFAULT_OPTIONS.fitnessNormalizerScore,
      scoreAfterLearning:
        options.scoreAfterLearning ?? DEFAULT_OPTIONS.scoreAfterLearning,
      observationEncoding:
        options.observationEncoding ?? DEFAULT_OPTIONS.observationEncoding,
    }
    validateOptions(resolved)
    this.options = resolved
    this.description = {
      inputs: asteroidsPolicyInputCount(resolved.observationEncoding),
      outputs: resolved.outputCount,
    }
    this.runtimeOptions = runtimeOptions as
      | EnvironmentRuntimeOptions<StepAgentFactory, StepAgentFactoryOptions>
      | undefined
  }

  toFactoryOptions(): AsteroidsFactoryOptions {
    return { ...this.options }
  }

  /** Run a caller-owned agent without constructing an evolution session. */
  async runAgent(
    agent: StepAgent,
    options: AsteroidsAgentRunOptions
  ): Promise<AsteroidsEpisodeBatch> {
    if (options.seed.length === 0) {
      throw new Error('Asteroids agent-run seed cannot be empty')
    }
    if (
      options.totalDecisionBudget != null &&
      (!Number.isSafeInteger(options.totalDecisionBudget) ||
        options.totalDecisionBudget <= 0)
    ) {
      throw new Error(
        'Asteroids agent-run decision budget must be a positive integer'
      )
    }
    if (
      options.episodeIndexOffset != null &&
      (!Number.isSafeInteger(options.episodeIndexOffset) ||
        options.episodeIndexOffset < 0)
    ) {
      throw new Error(
        'Asteroids agent-run episode offset must be a non-negative integer'
      )
    }
    const module = await loadALEModule()
    return this.runEpisodes(module, agent, createRNG(options.seed), undefined, {
      episodeIndexOffset: options.episodeIndexOffset ?? 0,
      ...(options.totalDecisionBudget == null
        ? {}
        : { totalDecisionBudget: options.totalDecisionBudget }),
    })
  }

  evaluate(): number {
    throw new Error('Asteroids evaluation is asynchronous')
  }

  async evaluateAsync(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): Promise<number> {
    const module = await loadALEModule()
    const factory = this.runtimeOptions?.createAgent ?? createVanillaStepAgent
    const options = (this.runtimeOptions?.agentOptions ??
      {}) as StepAgentFactoryOptions
    const agent = factory(executor, options, context)
    const policyProbes: Float64Array[] = []
    // Score the unadapted deterministic actor on the exact game pack used by
    // the final frozen actor. Asteroids PPO deliberately leaves observation
    // normalization disabled, so this forward-only policy is an exact control.
    const preLearning = this.options.scoreAfterLearning
      ? this.runEpisodes(
          module,
          createVanillaStepAgent(executor),
          this.createPhaseRNG(context, 'score'),
          policyProbes
        )
      : undefined
    if (preLearning != null) {
      context?.recordTelemetry?.(
        executor,
        'asteroids.actorRepresentationHealth',
        assessAsteroidsActorRepresentation(
          executor,
          policyProbes,
          ASTEROIDS_ACTION_COUNT
        )
      )
    }
    // Vanilla is already a frozen scoring policy. Give it the same score-phase
    // game pack used to score a finalized learned candidate; only PPO receives
    // the separate adaptation pack.
    const adaptationRng = this.createPhaseRNG(
      context,
      this.options.scoreAfterLearning ? 'adaptation' : 'score'
    )
    const adaptation = this.runEpisodes(module, agent, adaptationRng)

    let scored = adaptation
    if (this.options.scoreAfterLearning) {
      if (!isTrainableExecutor(executor)) {
        throw new Error(
          'Asteroids post-learning scoring requires a trainable executor'
        )
      }
      const scoreFrozenCandidate = (candidateExecutor: StaticExecutor) => {
        const frozenAgent = createFrozenStepAgent(agent, candidateExecutor)
        const result = this.runEpisodes(
          module,
          frozenAgent,
          this.createPhaseRNG(context, 'score')
        )
        frozenAgent.finalize()
        return { score: this.toFitness(result.meanReturn), result }
      }
      const finalization = finalizeLearningEvaluation({
        executor,
        context,
        onlineAdaptationScore: this.toFitness(adaptation.meanReturn),
        finalizeAdaptation: () => agent.finalize(),
        scoreFixedCandidate: scoreFrozenCandidate,
        shouldScoreFixedCandidate: () =>
          (executor.getDevelopmentMetrics().initialMaterializationCount ?? 0) >
          0,
        scoreCandidate: scoreFrozenCandidate,
      })
      scored = finalization.result
      if (finalization.fixedTopologyResult != null) {
        const fixedResult = finalization.fixedTopologyResult
        context?.recordTelemetry?.(
          executor,
          'asteroids.fixedTopologyMeanRawReturn',
          fixedResult.meanReturn
        )
        context?.recordTelemetry?.(
          executor,
          'asteroids.fixedTopologySeedPack',
          fixedResult.seedPack
        )
        context?.recordTelemetry?.(
          executor,
          'redevelopment-policy-kl',
          computePolicyKLDivergence(
            finalization.fixedTopologyExecutor,
            finalization.candidate.executor,
            policyProbes,
            { kind: 'categorical', categories: ASTEROIDS_ACTION_COUNT }
          )
        )
      }
    } else {
      agent.finalize()
    }

    context?.recordTelemetry?.(
      executor,
      'asteroids.meanRawReturn',
      scored.meanReturn
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.meanDecisionSteps',
      scored.meanDecisionSteps
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.meanRewardEvents',
      scored.meanRewardEvents
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.meanActiveAsteroids',
      scored.meanActiveAsteroids
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.meanEmulatorFrames',
      scored.meanEmulatorFrames
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.playerProjectilesFired',
      scored.playerProjectilesFired
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.attributedTargetHits',
      scored.attributedTargetHits
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.wastedPlayerProjectiles',
      scored.wastedPlayerProjectiles
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.unattributedPositiveReward',
      scored.unattributedPositiveReward
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.unresolvedPlayerProjectiles',
      scored.unresolvedPlayerProjectiles
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.naturalTerminations',
      scored.naturalTerminations
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.aleTruncations',
      scored.aleTruncations
    )
    context?.recordTelemetry?.(
      executor,
      'asteroids.decisionCapTruncations',
      scored.decisionCapTruncations
    )
    if (this.options.scoreAfterLearning) {
      if (preLearning == null) {
        throw new Error('Asteroids learned scoring is missing its pre-score')
      }
      context?.recordTelemetry?.(
        executor,
        'asteroids.preLearningMeanRawReturn',
        preLearning.meanReturn
      )
      context?.recordTelemetry?.(
        executor,
        'asteroids.preLearningSeedPack',
        preLearning.seedPack
      )
      context?.recordTelemetry?.(
        executor,
        'asteroids.adaptationMeanRawReturn',
        adaptation.meanReturn
      )
      context?.recordTelemetry?.(
        executor,
        'asteroids.adaptationSeedPack',
        adaptation.seedPack
      )
      if (hasAsteroidsActorCriticOptimizationMetrics(executor)) {
        context?.recordTelemetry?.(
          executor,
          'asteroids.actorCriticOptimization',
          executor.getActorCriticOptimizationMetrics()
        )
      }
    }
    context?.recordTelemetry?.(executor, 'asteroids.seedPack', scored.seedPack)
    return this.toFitness(scored.meanReturn)
  }

  private runEpisodes(
    module: ALEModule,
    agent: StepAgent,
    rng: RNG,
    policyProbes?: Float64Array[],
    runOptions: ResolvedAsteroidsAgentRunOptions = { episodeIndexOffset: 0 }
  ): AsteroidsEpisodeBatch {
    let totalReturn = 0
    let totalSteps = 0
    let totalRewardEvents = 0
    let totalActiveAsteroids = 0
    let totalEmulatorFrames = 0
    let playerProjectilesFired = 0
    let attributedTargetHits = 0
    let wastedPlayerProjectiles = 0
    let unattributedPositiveReward = 0
    let unresolvedPlayerProjectiles = 0
    let naturalTerminations = 0
    let aleTruncations = 0
    let decisionCapTruncations = 0
    const episodeSeeds: AsteroidsEpisodeSeed[] = []
    const usedAleSeeds = new Set<number>()
    const episodeLimit =
      runOptions.totalDecisionBudget == null
        ? this.options.episodes
        : Number.MAX_SAFE_INTEGER
    for (let localEpisode = 0; localEpisode < episodeLimit; localEpisode++) {
      if (
        runOptions.totalDecisionBudget != null &&
        totalSteps >= runOptions.totalDecisionBudget
      ) {
        break
      }
      const episodeIndex = runOptions.episodeIndexOffset + localEpisode
      const episodeRNG = rng.derive('episodes').deriveInt(episodeIndex)
      const aleSeed = uniqueAleSeed(episodeRNG, usedAleSeeds)
      const ale = this.createALE(module, aleSeed)
      try {
        const actions = ale.getMinimalActionSet()
        if (actions.length !== ASTEROIDS_ACTION_COUNT) {
          throw new Error(
            `Asteroids expected ${ASTEROIDS_ACTION_COUNT} minimal actions, received ${actions.length}`
          )
        }
        ale.resetGame()
        const worldModel = new AsteroidsWorldModel()
        const policyEncoder = new AsteroidsPolicyObservationEncoder(
          this.options.observationEncoding
        )
        const contextClassifier = new AsteroidsDecisionContextClassifier()
        let worldStep = worldModel.observe({
          scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
          emulatorFrame: ale.getFrameNumber(),
          decisionIndex: -1,
          rawReward: 0,
          lives: ale.lives(),
        })
        const noopCount =
          this.options.maxNoops === 0
            ? 0
            : episodeRNG
                .derive('initial-noops')
                .genIntRange(0, this.options.maxNoops + 1)
        for (let noop = 0; noop < noopCount && !ale.gameOver(); noop++) {
          for (
            let heldFrame = 0;
            heldFrame < this.options.frameSkip && !ale.gameOver();
            heldFrame++
          ) {
            const rawReward = ale.act(0)
            worldStep = worldModel.observe({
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
          worldModel.reset()
          worldStep = worldModel.observe({
            scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
            emulatorFrame: ale.getFrameNumber(),
            decisionIndex: -1,
            rawReward: 0,
            lives: ale.lives(),
          })
        }

        let observation = policyEncoder.encode(worldStep.state)
        let episodeReturn = 0
        let steps = 0
        let rewardEvents = 0
        let previousAction = 0
        let terminalReason: AsteroidsEpisodeTerminalReason = 'decision-cap'
        agent.startEpisode({
          episodeIndex,
          type: 'ALE/Asteroids-v5',
          phase: 'evaluation',
          metadata: {
            frameSkip: this.options.frameSkip,
            observation: this.options.observationEncoding,
          },
        })

        for (let step = 0; step < this.options.maxEpisodeSteps; step++) {
          if (
            policyProbes != null &&
            policyProbes.length < REDEVELOPMENT_POLICY_PROBE_LIMIT
          ) {
            policyProbes.push(Float64Array.from(observation))
          }
          const decisionContext = contextClassifier.classify({
            state: worldStep.state,
            observation,
            decisionIndex: step,
          })
          const actionValues = agent.act(observation)
          let actionIndex: number
          try {
            actionIndex = argmax(actionValues, ASTEROIDS_ACTION_COUNT)
          } finally {
            releaseOutput(actionValues)
          }
          const selectedAction = actions[actionIndex]
          if (selectedAction == null)
            throw new Error('Asteroids action is missing')
          const action =
            episodeRNG.derive('sticky-actions').deriveInt(step).gen() <
            this.options.stickyActionProbability
              ? previousAction
              : selectedAction
          previousAction = action
          let rawReward = 0
          const events: AsteroidsEvent[] = []
          for (
            let heldFrame = 0;
            heldFrame < this.options.frameSkip &&
            !ale.gameOver() &&
            !ale.gameTruncated();
            heldFrame++
          ) {
            const frameReward = ale.act(action)
            rawReward += frameReward
            worldStep = worldModel.observe({
              scene: decodeAsteroidsRamScene(Uint8Array.from(ale.getRAM())),
              emulatorFrame: ale.getFrameNumber(),
              decisionIndex: step,
              rawReward: frameReward,
              lives: ale.lives(),
            })
            events.push(...worldStep.events)
          }
          const nextObservation = policyEncoder.encode(worldStep.state)
          const terminated = ale.gameOver()
          const aleTruncated = ale.gameTruncated()
          const decisionCapTruncated =
            !terminated &&
            !aleTruncated &&
            (step + 1 >= this.options.maxEpisodeSteps ||
              (runOptions.totalDecisionBudget != null &&
                totalSteps + steps + 1 >= runOptions.totalDecisionBudget))
          const truncated = aleTruncated || decisionCapTruncated
          if (terminated || truncated) {
            events.push(...worldModel.finish(ale.getFrameNumber()))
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
                episodeIndex,
                decisionIndex: step,
                selectedActionIndex: actionIndex,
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
          episodeReturn += rawReward
          if (rawReward !== 0) rewardEvents++
          totalActiveAsteroids += worldStep.state.asteroids.length
          playerProjectilesFired += attribution.firedProjectileIds.length
          attributedTargetHits += attribution.hitProjectileIds.length
          wastedPlayerProjectiles += attribution.wastedProjectileIds.length
          unattributedPositiveReward += attribution.unattributedPositiveReward
          unresolvedPlayerProjectiles +=
            attribution.unresolvedProjectileIds.length
          steps = step + 1
          observation = nextObservation
          if (terminated || truncated) {
            terminalReason = terminated
              ? 'game-over'
              : aleTruncated
                ? 'ale-truncated'
                : 'decision-cap'
            agent.endEpisode({
              fitness: episodeReturn,
              episodeReturn,
              totalSteps: steps,
              terminated,
              truncated,
              metadata: { lives: ale.lives() },
            })
            break
          }
        }
        totalReturn += episodeReturn
        totalSteps += steps
        totalRewardEvents += rewardEvents
        const emulatorFrames = ale.getFrameNumber()
        totalEmulatorFrames += emulatorFrames
        if (terminalReason === 'game-over') naturalTerminations++
        else if (terminalReason === 'ale-truncated') aleTruncations++
        else decisionCapTruncations++
        episodeSeeds.push({
          episodeSeed: episodeRNG.toSeed(),
          aleSeed,
          noopCount,
          rawReturn: episodeReturn,
          decisions: steps,
          emulatorFrames,
          terminalReason,
        })
      } finally {
        disposeALE(ale)
      }
    }

    return {
      meanReturn:
        episodeSeeds.length === 0 ? 0 : totalReturn / episodeSeeds.length,
      meanDecisionSteps:
        episodeSeeds.length === 0 ? 0 : totalSteps / episodeSeeds.length,
      meanRewardEvents:
        episodeSeeds.length === 0 ? 0 : totalRewardEvents / episodeSeeds.length,
      meanActiveAsteroids:
        totalSteps === 0 ? 0 : totalActiveAsteroids / totalSteps,
      meanEmulatorFrames:
        episodeSeeds.length === 0
          ? 0
          : totalEmulatorFrames / episodeSeeds.length,
      playerProjectilesFired,
      attributedTargetHits,
      wastedPlayerProjectiles,
      unattributedPositiveReward,
      unresolvedPlayerProjectiles,
      naturalTerminations,
      aleTruncations,
      decisionCapTruncations,
      seedPack: { episodes: episodeSeeds },
    }
  }

  private createALE(module: ALEModule, randomSeed: number): ALEInterface {
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', randomSeed)
    ale.setInt('frame_skip', 1)
    ale.setFloat('repeat_action_probability', 0)
    ale.setBool('color_averaging', true)
    withoutConsoleNoise(() => ale.loadROM('/roms/asteroids.bin'))
    ale.setMode(ASTEROIDS_ALE_MODE)
    ale.setDifficulty(ASTEROIDS_ALE_DIFFICULTY)
    return ale
  }

  private createPhaseRNG(
    context: PartialEvaluationContext | undefined,
    phase: 'adaptation' | 'score'
  ): RNG {
    return (context?.rng ?? createRNG(this.options.seed)).derive(
      `asteroids:${phase}`
    )
  }

  private toFitness(meanReturn: number): number {
    if (!this.options.normalizeFitness) return meanReturn
    return asteroidsReturnToFitness(
      meanReturn,
      this.options.fitnessNormalizerScore
    )
  }
}

export type AsteroidsEpisodeTerminalReason =
  | 'game-over'
  | 'ale-truncated'
  | 'decision-cap'
  | 'checkpoint-restart'

export interface AsteroidsStepAttribution {
  firedProjectileIds: number[]
  hitProjectileIds: number[]
  wastedProjectileIds: number[]
  unresolvedProjectileIds: number[]
  originatingDecisionIndices: number[]
  unattributedPositiveReward: number
}

export interface AsteroidsStepInfo {
  rawReward: number
  lives: number
  events: AsteroidsEvent[]
  attribution: AsteroidsStepAttribution
  decisionContext: AsteroidsDecisionContext
  decisionTrace: {
    streamIndex?: number
    episodeIndex: number
    decisionIndex: number
    selectedActionIndex: number
    selectedAction: number
    appliedAction: number
  }
  truncationReason?: 'ale' | 'decision-cap'
}

export interface AsteroidsAgentRunOptions {
  seed: string
  totalDecisionBudget?: number
  episodeIndexOffset?: number
}

interface ResolvedAsteroidsAgentRunOptions {
  episodeIndexOffset: number
  totalDecisionBudget?: number
}

export interface AsteroidsEpisodeBatch {
  meanReturn: number
  meanDecisionSteps: number
  meanRewardEvents: number
  meanActiveAsteroids: number
  meanEmulatorFrames: number
  playerProjectilesFired: number
  attributedTargetHits: number
  wastedPlayerProjectiles: number
  unattributedPositiveReward: number
  unresolvedPlayerProjectiles: number
  naturalTerminations: number
  aleTruncations: number
  decisionCapTruncations: number
  seedPack: {
    episodes: AsteroidsEpisodeSeed[]
  }
}

export interface AsteroidsEpisodeSeed {
  episodeSeed: string
  aleSeed: number
  noopCount: number
  rawReturn: number
  decisions: number
  emulatorFrames: number
  terminalReason: AsteroidsEpisodeTerminalReason
}

export function summarizeAsteroidsEvents(
  events: readonly AsteroidsEvent[]
): AsteroidsStepAttribution {
  const firedProjectileIds: number[] = []
  const hitProjectileIds: number[] = []
  const wastedProjectileIds: number[] = []
  const unresolvedProjectileIds: number[] = []
  const originatingDecisionIndices = new Set<number>()
  let unattributedPositiveReward = 0
  for (const event of events) {
    if (event.type === 'player_projectile_fired') {
      firedProjectileIds.push(event.projectileId)
      originatingDecisionIndices.add(event.firedDecisionIndex)
    } else if (event.type === 'target_hit') {
      hitProjectileIds.push(event.projectileId)
      originatingDecisionIndices.add(event.firedDecisionIndex)
    } else if (
      event.type === 'player_projectile_expired' &&
      event.outcome === 'wasted'
    ) {
      wastedProjectileIds.push(event.projectileId)
      originatingDecisionIndices.add(event.firedDecisionIndex)
    } else if (
      event.type === 'player_projectile_expired' &&
      event.outcome === 'unknown'
    ) {
      unresolvedProjectileIds.push(event.projectileId)
      originatingDecisionIndices.add(event.firedDecisionIndex)
    } else if (event.type === 'reward_unattributed') {
      unattributedPositiveReward += event.unattributedReward
    } else if (event.type === 'player_projectile_unresolved') {
      unresolvedProjectileIds.push(event.projectileId)
      originatingDecisionIndices.add(event.firedDecisionIndex)
    }
  }
  return {
    firedProjectileIds,
    hitProjectileIds,
    wastedProjectileIds,
    unresolvedProjectileIds,
    originatingDecisionIndices: Array.from(originatingDecisionIndices).sort(
      (left, right) => left - right
    ),
    unattributedPositiveReward,
  }
}

function uniqueAleSeed(rng: RNG, used: Set<number>): number {
  const limit = 0x7fffffff
  let seed = rng.derive('ale').genIntRange(0, limit)
  while (used.has(seed)) seed = (seed + 1) % limit
  used.add(seed)
  return seed
}

function argmax(values: Float64Array, count: number): number {
  if (values.length < count) {
    throw new Error(`Asteroids expected at least ${count} policy outputs`)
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

function releaseOutput(output: Float64Array): void {
  const releasable = output as Float64Array & { release?: () => void }
  releasable.release?.()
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

function validateOptions(options: AsteroidsEnvironmentOptions): void {
  if (!ASTEROIDS_POLICY_ENCODINGS.includes(options.observationEncoding)) {
    throw new Error(
      `Unknown Asteroids observation encoding: ${options.observationEncoding}`
    )
  }
  for (const [label, value] of [
    ['output count', options.outputCount],
    ['episodes', options.episodes],
    ['maximum episode steps', options.maxEpisodeSteps],
    ['frame skip', options.frameSkip],
  ] as const) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`Asteroids ${label} must be a positive integer`)
    }
  }
  if (!Number.isInteger(options.maxNoops) || options.maxNoops < 0) {
    throw new Error('Asteroids maximum no-ops must be a non-negative integer')
  }
  if (
    !Number.isFinite(options.stickyActionProbability) ||
    options.stickyActionProbability < 0 ||
    options.stickyActionProbability > 1
  ) {
    throw new Error(
      'Asteroids sticky-action probability must be between zero and one'
    )
  }
  if (
    !Number.isFinite(options.fitnessNormalizerScore) ||
    options.fitnessNormalizerScore <= 0
  ) {
    throw new Error('Asteroids fitness normalizer must be positive and finite')
  }
  if (options.seed.length === 0)
    throw new Error('Asteroids seed cannot be empty')
}
