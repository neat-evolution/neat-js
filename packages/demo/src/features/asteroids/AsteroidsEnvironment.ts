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
  createFrozenStepAgent,
  createVanillaStepAgent,
  type StepAgent,
  type StepAgentFactory,
  type StepAgentFactoryOptions,
} from '@neat-evolution/rl-core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import {
  ASTEROIDS_INPUT_ENCODING,
  ASTEROIDS_RAM_SIZE,
  ASTEROIDS_SCENE_INPUT_COUNT,
  AsteroidsRamSceneEncoder,
} from './AsteroidsRamScene.js'
import { disposeALE, loadALEModule } from './loadALE.js'

export const ASTEROIDS_ACTION_COUNT = 14
export { ASTEROIDS_RAM_SIZE, ASTEROIDS_SCENE_INPUT_COUNT }

/** Atari 2600 Asteroids rolls its displayed score after this value. */
export const ASTEROIDS_FITNESS_NORMALIZER_SCORE = 100_000
/** Stop short of rollover so the observed mean remains unambiguous. */
export const ASTEROIDS_ACHIEVEMENT_SCORE = 95_000
/** Preserve native point ratios while keeping PPO value targets manageable. */
export const ASTEROIDS_LEARNING_REWARD_SCALE = 100
/** ALE's conventional 108,000-frame evaluation cap at frame skip four. */
export const ASTEROIDS_STANDARD_MAX_DECISION_STEPS = 27_000

export function asteroidsReturnToFitness(meanReturn: number): number {
  return Math.min(
    1,
    Math.max(0, meanReturn) / ASTEROIDS_FITNESS_NORMALIZER_SCORE
  )
}

export function asteroidsFitnessToReturn(fitness: number): number {
  return Math.min(1, Math.max(0, fitness)) * ASTEROIDS_FITNESS_NORMALIZER_SCORE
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
  seed?: string
  normalizeFitness?: boolean
  scoreAfterLearning?: boolean
}

export interface AsteroidsEnvironmentOptions {
  outputCount: number
  episodes: number
  maxEpisodeSteps: number
  frameSkip: number
  maxNoops: number
  seed: string
  normalizeFitness: boolean
  scoreAfterLearning: boolean
}

const DEFAULT_OPTIONS: AsteroidsEnvironmentOptions = {
  outputCount: ASTEROIDS_ACTION_COUNT,
  episodes: 1,
  maxEpisodeSteps: 512,
  frameSkip: 4,
  maxNoops: 30,
  seed: 'demo:asteroids',
  normalizeFitness: true,
  scoreAfterLearning: false,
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
      seed: options.seed ?? DEFAULT_OPTIONS.seed,
      normalizeFitness:
        options.normalizeFitness ?? DEFAULT_OPTIONS.normalizeFitness,
      scoreAfterLearning:
        options.scoreAfterLearning ?? DEFAULT_OPTIONS.scoreAfterLearning,
    }
    validateOptions(resolved)
    this.options = resolved
    this.description = {
      inputs: ASTEROIDS_SCENE_INPUT_COUNT,
      outputs: resolved.outputCount,
    }
    this.runtimeOptions = runtimeOptions as
      | EnvironmentRuntimeOptions<StepAgentFactory, StepAgentFactoryOptions>
      | undefined
  }

  toFactoryOptions(): AsteroidsFactoryOptions {
    return { ...this.options }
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
    const adaptationRng = this.createPhaseRNG(context, 'adaptation')
    const adaptation = this.runEpisodes(module, agent, adaptationRng)

    let scored = adaptation
    if (this.options.scoreAfterLearning) {
      if (!isTrainableExecutor(executor)) {
        throw new Error(
          'Asteroids post-learning scoring requires a trainable executor'
        )
      }
      const finalization = finalizeLearningEvaluation({
        executor,
        context,
        onlineAdaptationScore: this.toFitness(adaptation.meanReturn),
        finalizeAdaptation: () => agent.finalize(),
        scoreCandidate: (candidateExecutor) => {
          const frozenAgent = createFrozenStepAgent(agent, candidateExecutor)
          const result = this.runEpisodes(
            module,
            frozenAgent,
            this.createPhaseRNG(context, 'score')
          )
          frozenAgent.finalize()
          return { score: this.toFitness(result.meanReturn), result }
        },
      })
      scored = finalization.result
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
    if (this.options.scoreAfterLearning) {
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
    }
    context?.recordTelemetry?.(executor, 'asteroids.seedPack', scored.seedPack)
    return this.toFitness(scored.meanReturn)
  }

  private runEpisodes(
    module: ALEModule,
    agent: StepAgent,
    rng: RNG
  ): AsteroidsEpisodeBatch {
    let totalReturn = 0
    let totalSteps = 0
    let totalRewardEvents = 0
    let totalActiveAsteroids = 0
    const episodeSeeds: AsteroidsEpisodeSeed[] = []
    const usedAleSeeds = new Set<number>()
    for (
      let episodeIndex = 0;
      episodeIndex < this.options.episodes;
      episodeIndex++
    ) {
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
        const noopCount =
          this.options.maxNoops === 0
            ? 0
            : episodeRNG
                .derive('initial-noops')
                .genIntRange(0, this.options.maxNoops + 1)
        episodeSeeds.push({
          episodeSeed: episodeRNG.toSeed(),
          aleSeed,
          noopCount,
        })
        for (let noop = 0; noop < noopCount && !ale.gameOver(); noop++) {
          ale.act(0)
        }
        if (ale.gameOver()) ale.resetGame()

        const sceneEncoder = new AsteroidsRamSceneEncoder()
        let observation = sceneEncoder.encode(Uint8Array.from(ale.getRAM()))
        let episodeReturn = 0
        let steps = 0
        let rewardEvents = 0
        agent.startEpisode({
          episodeIndex,
          type: 'ALE/Asteroids-v5',
          phase: 'evaluation',
          metadata: {
            frameSkip: this.options.frameSkip,
            observation: ASTEROIDS_INPUT_ENCODING,
          },
        })

        for (let step = 0; step < this.options.maxEpisodeSteps; step++) {
          const actionValues = agent.act(observation)
          let actionIndex: number
          try {
            actionIndex = argmax(actionValues, ASTEROIDS_ACTION_COUNT)
          } finally {
            releaseOutput(actionValues)
          }
          const action = actions[actionIndex]
          if (action == null) throw new Error('Asteroids action is missing')
          const rawReward = ale.act(action)
          const nextObservation = sceneEncoder.encode(
            Uint8Array.from(ale.getRAM())
          )
          const terminated = ale.gameOver()
          const truncated =
            ale.gameTruncated() || step + 1 >= this.options.maxEpisodeSteps
          agent.completeStep({
            reward: asteroidsRawRewardToLearningReward(rawReward),
            nextState: nextObservation,
            terminated,
            truncated,
            info: { rawReward, lives: ale.lives() },
          })
          episodeReturn += rawReward
          if (rawReward !== 0) rewardEvents++
          totalActiveAsteroids += sceneEncoder.activeAsteroidCount
          steps = step + 1
          observation = nextObservation
          if (terminated || truncated) {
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
      } finally {
        disposeALE(ale)
      }
    }

    return {
      meanReturn: totalReturn / this.options.episodes,
      meanDecisionSteps: totalSteps / this.options.episodes,
      meanRewardEvents: totalRewardEvents / this.options.episodes,
      meanActiveAsteroids:
        totalSteps === 0 ? 0 : totalActiveAsteroids / totalSteps,
      seedPack: { episodes: episodeSeeds },
    }
  }

  private createALE(module: ALEModule, randomSeed: number): ALEInterface {
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', randomSeed)
    ale.setInt('frame_skip', this.options.frameSkip)
    ale.setFloat('repeat_action_probability', 0.25)
    ale.setBool('color_averaging', true)
    withoutConsoleNoise(() => ale.loadROM('/roms/asteroids.bin'))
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
    return asteroidsReturnToFitness(meanReturn)
  }
}

interface AsteroidsEpisodeBatch {
  meanReturn: number
  meanDecisionSteps: number
  meanRewardEvents: number
  meanActiveAsteroids: number
  seedPack: {
    episodes: AsteroidsEpisodeSeed[]
  }
}

interface AsteroidsEpisodeSeed {
  episodeSeed: string
  aleSeed: number
  noopCount: number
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
  if (options.seed.length === 0)
    throw new Error('Asteroids seed cannot be empty')
}
