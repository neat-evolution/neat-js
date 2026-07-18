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
  createVanillaStepAgent,
  type StepAgent,
  type StepAgentFactory,
  type StepAgentFactoryOptions,
} from '@neat-evolution/rl-core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { disposeALE, loadALEModule } from './loadALE.js'

export const ASTEROIDS_ACTION_COUNT = 14
export const ASTEROIDS_RAM_INPUT_COUNT = 128
export const ASTEROIDS_SCREEN_SIDE = 16
export const ASTEROIDS_SCREEN_INPUT_COUNT =
  ASTEROIDS_SCREEN_SIDE * ASTEROIDS_SCREEN_SIDE * 2
export const ASTEROIDS_SUBSTRATE_RESOLUTION = 1_048_576

export function asteroidsReturnToFitness(meanReturn: number): number {
  return 1 - Math.exp(-Math.max(0, meanReturn) / 1_000)
}

export function asteroidsFitnessToReturn(fitness: number): number {
  if (fitness <= 0) return 0
  if (fitness >= 1) return Number.POSITIVE_INFINITY
  return -1_000 * Math.log(1 - fitness)
}

/** Two vertically stacked 16x16 panels: intensity followed by frame delta. */
export function createAsteroidsScreenInputPoints(): Array<
  [x: number, y: number]
> {
  const rows = ASTEROIDS_SCREEN_SIDE * 2
  const points: Array<[x: number, y: number]> = []
  for (let row = 0; row < rows; row++) {
    const y = Math.round(
      -ASTEROIDS_SUBSTRATE_RESOLUTION +
        (2 * ASTEROIDS_SUBSTRATE_RESOLUTION * row) / (rows - 1)
    )
    for (let column = 0; column < ASTEROIDS_SCREEN_SIDE; column++) {
      const x = Math.round(
        -ASTEROIDS_SUBSTRATE_RESOLUTION +
          (2 * ASTEROIDS_SUBSTRATE_RESOLUTION * column) /
            (ASTEROIDS_SCREEN_SIDE - 1)
      )
      points.push([x, y])
    }
  }
  return points
}

export interface AsteroidsFactoryOptions {
  outputCount?: number
  episodes?: number
  maxEpisodeSteps?: number
  frameSkip?: number
  maxNoops?: number
  observation?: 'ram' | 'screen'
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
  observation: 'ram' | 'screen'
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
  observation: 'ram',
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
      observation: options.observation ?? DEFAULT_OPTIONS.observation,
      seed: options.seed ?? DEFAULT_OPTIONS.seed,
      normalizeFitness:
        options.normalizeFitness ?? DEFAULT_OPTIONS.normalizeFitness,
      scoreAfterLearning:
        options.scoreAfterLearning ?? DEFAULT_OPTIONS.scoreAfterLearning,
    }
    validateOptions(resolved)
    this.options = resolved
    this.description = {
      inputs:
        resolved.observation === 'ram'
          ? ASTEROIDS_RAM_INPUT_COUNT
          : ASTEROIDS_SCREEN_INPUT_COUNT,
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
    const adaptation = this.runEpisodes(
      module,
      agent,
      this.createPhaseRNG(context, 'adaptation')
    )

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
          const frozenAgent = createVanillaStepAgent(candidateExecutor)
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
    if (this.options.scoreAfterLearning) {
      context?.recordTelemetry?.(
        executor,
        'asteroids.adaptationMeanRawReturn',
        adaptation.meanReturn
      )
    }
    return this.toFitness(scored.meanReturn)
  }

  private runEpisodes(
    module: ALEModule,
    agent: StepAgent,
    rng: RNG
  ): AsteroidsEpisodeBatch {
    const ale = this.createALE(module, rng)
    const actions = ale.getMinimalActionSet()
    if (actions.length !== ASTEROIDS_ACTION_COUNT) {
      disposeALE(ale)
      throw new Error(
        `Asteroids expected ${ASTEROIDS_ACTION_COUNT} minimal actions, received ${actions.length}`
      )
    }

    let totalReturn = 0
    let totalSteps = 0
    try {
      for (
        let episodeIndex = 0;
        episodeIndex < this.options.episodes;
        episodeIndex++
      ) {
        ale.resetGame()
        const episodeRNG = rng.deriveInt(episodeIndex)
        const noopCount =
          this.options.maxNoops === 0
            ? 0
            : episodeRNG.genIntRange(0, this.options.maxNoops + 1)
        for (let noop = 0; noop < noopCount && !ale.gameOver(); noop++) {
          ale.act(0)
        }
        if (ale.gameOver()) ale.resetGame()

        let frame = this.readFrame(ale)
        let observation = this.toObservation(frame)
        let episodeReturn = 0
        let steps = 0
        agent.startEpisode({
          episodeIndex,
          type: 'ALE/Asteroids-v5',
          phase: 'evaluation',
          metadata: {
            frameSkip: this.options.frameSkip,
            observation: this.options.observation,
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
          const nextFrame = this.readFrame(ale)
          const nextObservation = this.toObservation(nextFrame, frame)
          const terminated = ale.gameOver()
          const truncated =
            ale.gameTruncated() || step + 1 >= this.options.maxEpisodeSteps
          agent.completeStep({
            reward: Math.sign(rawReward),
            nextState: nextObservation,
            terminated,
            truncated,
            info: { rawReward, lives: ale.lives() },
          })
          episodeReturn += rawReward
          steps = step + 1
          frame = nextFrame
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
      }
    } finally {
      disposeALE(ale)
    }

    return {
      meanReturn: totalReturn / this.options.episodes,
      meanDecisionSteps: totalSteps / this.options.episodes,
    }
  }

  private createALE(module: ALEModule, rng: RNG): ALEInterface {
    const ale = new module.ALEInterface()
    ale.setInt('random_seed', rng.genIntRange(0, 0x7fffffff))
    ale.setInt('frame_skip', this.options.frameSkip)
    ale.setFloat('repeat_action_probability', 0.25)
    ale.setBool('color_averaging', true)
    withoutConsoleNoise(() => ale.loadROM('/roms/asteroids.bin'))
    return ale
  }

  private readFrame(ale: ALEInterface): Uint8Array {
    return this.options.observation === 'ram'
      ? Uint8Array.from(ale.getRAM())
      : Uint8Array.from(ale.getScreenGrayscale())
  }

  private toObservation(
    frame: Uint8Array,
    previousFrame?: Uint8Array
  ): Float64Array {
    if (this.options.observation === 'ram') {
      const observation = new Float64Array(ASTEROIDS_RAM_INPUT_COUNT)
      for (let index = 0; index < observation.length; index++) {
        observation[index] = ((frame[index] ?? 0) - 127.5) / 127.5
      }
      return observation
    }

    const width = 160
    const height = 210
    const cells = ASTEROIDS_SCREEN_SIDE * ASTEROIDS_SCREEN_SIDE
    const observation = new Float64Array(cells * 2)
    for (let y = 0; y < ASTEROIDS_SCREEN_SIDE; y++) {
      const sourceY = Math.min(
        height - 1,
        Math.floor(((y + 0.5) * height) / ASTEROIDS_SCREEN_SIDE)
      )
      for (let x = 0; x < ASTEROIDS_SCREEN_SIDE; x++) {
        const sourceX = Math.min(
          width - 1,
          Math.floor(((x + 0.5) * width) / ASTEROIDS_SCREEN_SIDE)
        )
        const sourceIndex = sourceY * width + sourceX
        const cell = y * ASTEROIDS_SCREEN_SIDE + x
        const value = (frame[sourceIndex] ?? 0) / 255
        const previous = (previousFrame?.[sourceIndex] ?? 0) / 255
        observation[cell] = value
        observation[cells + cell] = value - previous
      }
    }
    return observation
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
