import type {
  Environment,
  EnvironmentDescription,
} from '@neat-evolution/environment'
import {
  createVanillaStepAgent,
  type PartialEvaluationContext,
  type StepAgent,
} from '@neat-evolution/evaluation-runtime'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import {
  CART_POLE_ACTION_COUNT,
  CART_POLE_INPUT_COUNT,
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
  cartPoleFitnessReward,
} from './CartPole.ts'

export interface CartPoleFactoryOptions {
  episodes?: number
  maxEpisodeSteps?: number
  seed?: string
  fitnessProfile?: CartPoleFitnessProfile
  startProfile?: CartPoleStartProfile
  startSource?: 'fixed' | 'evaluation'
  normalizeFitness?: boolean
}

export interface CartPoleEnvironmentOptions {
  episodes: number
  maxEpisodeSteps: number
  seed: string
  fitnessProfile: CartPoleFitnessProfile
  startProfile: CartPoleStartProfile
  startSource: 'fixed' | 'evaluation'
  normalizeFitness: boolean
}

const DEFAULT_OPTIONS: CartPoleEnvironmentOptions = {
  episodes: 8,
  maxEpisodeSteps: CART_POLE_V1_MAX_EPISODE_STEPS,
  seed: 'project-05a-cartpole-v1',
  fitnessProfile: 'v1',
  startProfile: 'v1',
  startSource: 'fixed',
  normalizeFitness: false,
}

export class CartPoleEnvironment implements Environment<CartPoleFactoryOptions> {
  public readonly description: EnvironmentDescription
  public readonly isAsync = false
  public readonly options: Readonly<CartPoleEnvironmentOptions>

  constructor(options: CartPoleFactoryOptions = {}) {
    const resolved: CartPoleEnvironmentOptions = {
      episodes: options.episodes ?? DEFAULT_OPTIONS.episodes,
      maxEpisodeSteps:
        options.maxEpisodeSteps ?? DEFAULT_OPTIONS.maxEpisodeSteps,
      seed: options.seed ?? DEFAULT_OPTIONS.seed,
      fitnessProfile: options.fitnessProfile ?? DEFAULT_OPTIONS.fitnessProfile,
      startProfile: options.startProfile ?? DEFAULT_OPTIONS.startProfile,
      startSource: options.startSource ?? DEFAULT_OPTIONS.startSource,
      normalizeFitness:
        options.normalizeFitness ?? DEFAULT_OPTIONS.normalizeFitness,
    }
    validateOptions(resolved)
    this.options = resolved
    this.description = {
      inputs: CART_POLE_INPUT_COUNT,
      outputs: CART_POLE_ACTION_COUNT,
    }
  }

  toFactoryOptions(): CartPoleFactoryOptions {
    return { ...this.options }
  }

  evaluate(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number {
    return this.evaluateStepAgent(
      createVanillaStepAgent(executor),
      context,
      executor
    )
  }

  evaluateStepAgent(
    agent: StepAgent,
    context?: PartialEvaluationContext,
    executor?: StaticExecutor
  ): number {
    const scored = this.runEpisodes(agent, context)
    agent.finalize()

    if (context != null && executor != null) {
      context.recordTelemetry?.(
        executor,
        'cartpole.episodeReturns',
        Array.from(scored.episodeReturns)
      )
      context.recordTelemetry?.(
        executor,
        'cartpole.meanReturn',
        scored.meanReturn
      )
      context.recordTelemetry?.(
        executor,
        'cartpole.terminationRate',
        scored.terminationRate
      )
      context.recordTelemetry?.(
        executor,
        'cartpole.seedPack',
        scored.episodeSeeds
      )
    }
    return this.toFitness(scored)
  }

  private toFitness(batch: CartPoleEpisodeBatch): number {
    return this.options.normalizeFitness
      ? batch.meanReturn / this.options.maxEpisodeSteps
      : batch.meanReturn
  }

  private runEpisodes(
    agent: StepAgent,
    context: PartialEvaluationContext | undefined
  ): CartPoleEpisodeBatch {
    const episodeReturns = new Float64Array(this.options.episodes)
    const simulator = new CartPole(this.options.maxEpisodeSteps)
    let totalReturn = 0
    let terminationCount = 0
    const episodeSeeds: string[] = []
    const inputs = new Float64Array(CART_POLE_INPUT_COUNT)

    for (
      let episodeIndex = 0;
      episodeIndex < this.options.episodes;
      episodeIndex++
    ) {
      const startRng = this.createStartRNG(context, episodeIndex)
      episodeSeeds.push(startRng.toSeed())
      let observation = simulator.reset(startRng, this.options.startProfile)
      let episodeReturn = 0
      agent.startEpisode({
        episodeIndex,
        type: 'cartpole-v1',
        phase: 'evaluation',
        metadata: { maxEpisodeSteps: this.options.maxEpisodeSteps },
      })

      for (let step = 0; step < this.options.maxEpisodeSteps; step++) {
        const actionValues = agent.act(toInputs(observation, inputs))
        let action: number
        try {
          action = argmax(actionValues, CART_POLE_ACTION_COUNT)
        } finally {
          releaseOutput(actionValues)
        }
        const outcome = simulator.step(action)
        const fitnessReward = cartPoleFitnessReward(
          outcome.observation,
          this.options.fitnessProfile
        )
        episodeReturn += fitnessReward

        agent.completeStep({
          reward: fitnessReward,
          nextState: outcome.observation,
          terminated: outcome.terminated,
          truncated: outcome.truncated,
        })
        observation = outcome.observation

        if (outcome.terminated || outcome.truncated) {
          if (outcome.terminated) terminationCount++
          agent.endEpisode({
            fitness: episodeReturn,
            episodeReturn,
            totalSteps: step + 1,
            terminated: outcome.terminated,
            truncated: outcome.truncated,
          })
          break
        }
      }

      episodeReturns[episodeIndex] = episodeReturn
      totalReturn += episodeReturn
    }

    return {
      episodeReturns,
      meanReturn: totalReturn / this.options.episodes,
      terminationRate: terminationCount / this.options.episodes,
      episodeSeeds,
    }
  }

  private createStartRNG(
    context: PartialEvaluationContext | undefined,
    episodeIndex: number
  ) {
    return this.options.startSource === 'evaluation'
      ? (context?.rng ?? createRNG(this.options.seed)).derive(
          `cartpole-start:${episodeIndex}`
        )
      : createRNG(`${this.options.seed}:episode:${episodeIndex}`)
  }
}

/**
 * What a network reads. The two speeds have no limit, so they go through tanh:
 * docs/settings.md#before-the-settings
 */
function toInputs(
  [position, speed, angle, angularSpeed]: Float64Array,
  inputs: Float64Array
): Float64Array {
  inputs[0] = position as number
  inputs[1] = Math.tanh(speed as number)
  inputs[2] = angle as number
  inputs[3] = Math.tanh(angularSpeed as number)
  return inputs
}

interface CartPoleEpisodeBatch {
  episodeReturns: Float64Array
  meanReturn: number
  terminationRate: number
  episodeSeeds: string[]
}

function releaseOutput(output: Float64Array): void {
  if (
    'release' in output &&
    typeof (output as unknown as { release: () => void }).release === 'function'
  ) {
    ;(output as unknown as { release: () => void }).release()
  }
}

function argmax(values: Float64Array, count: number): number {
  if (values.length < count) {
    throw new Error(`CartPole expected at least ${count} outputs`)
  }
  let bestIndex = 0
  let bestValue = values[0] as number
  for (let i = 1; i < count; i++) {
    const value = values[i] as number
    if (value > bestValue) {
      bestValue = value
      bestIndex = i
    }
  }
  return bestIndex
}

function validateOptions(options: CartPoleEnvironmentOptions): void {
  if (!Number.isInteger(options.episodes) || options.episodes <= 0) {
    throw new Error('CartPole episodes must be a positive integer')
  }
  if (
    !Number.isInteger(options.maxEpisodeSteps) ||
    options.maxEpisodeSteps <= 0
  ) {
    throw new Error('CartPole max episode steps must be a positive integer')
  }
  if (options.seed.length === 0) {
    throw new Error('CartPole seed cannot be empty')
  }
  if (options.startSource !== 'fixed' && options.startSource !== 'evaluation') {
    throw new Error('CartPole start source must be "fixed" or "evaluation"')
  }
}
