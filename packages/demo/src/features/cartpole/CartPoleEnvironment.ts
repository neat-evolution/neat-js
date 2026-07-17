import type {
  Environment,
  EnvironmentDescription,
} from '@neat-evolution/environment'
import type {
  EnvironmentInitOptions,
  PartialEvaluationContext,
} from '@neat-evolution/execution-manager'
import type { StaticExecutor } from '@neat-evolution/executor'
import {
  createVanillaStepAgent,
  type StepAgent,
  type StepAgentFactory,
  type StepAgentFactoryOptions,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import {
  CART_POLE_ACTION_COUNT,
  CART_POLE_INPUT_COUNT,
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  cartPoleTeacherAction,
} from './CartPole.js'

export interface CartPoleFactoryOptions {
  outputCount?: number
  episodes?: number
  maxEpisodeSteps?: number
  seed?: string
  teacherTargets?: boolean
}

export interface CartPoleEnvironmentOptions {
  outputCount: number
  episodes: number
  maxEpisodeSteps: number
  seed: string
  teacherTargets: boolean
}

const DEFAULT_OPTIONS: CartPoleEnvironmentOptions = {
  outputCount: CART_POLE_ACTION_COUNT,
  episodes: 8,
  maxEpisodeSteps: CART_POLE_V1_MAX_EPISODE_STEPS,
  seed: 'project-05a-cartpole-v1',
  teacherTargets: false,
}

export class CartPoleEnvironment
  implements Environment<CartPoleFactoryOptions>
{
  public readonly description: EnvironmentDescription
  public readonly isAsync = false
  public readonly options: Readonly<CartPoleEnvironmentOptions>
  private readonly initOptions:
    | EnvironmentInitOptions<StepAgentFactory, StepAgentFactoryOptions>
    | undefined

  constructor(
    options: CartPoleFactoryOptions = {},
    initOptions?: EnvironmentInitOptions
  ) {
    const resolved: CartPoleEnvironmentOptions = {
      outputCount: options.outputCount ?? DEFAULT_OPTIONS.outputCount,
      episodes: options.episodes ?? DEFAULT_OPTIONS.episodes,
      maxEpisodeSteps:
        options.maxEpisodeSteps ?? DEFAULT_OPTIONS.maxEpisodeSteps,
      seed: options.seed ?? DEFAULT_OPTIONS.seed,
      teacherTargets: options.teacherTargets ?? DEFAULT_OPTIONS.teacherTargets,
    }
    validateOptions(resolved)
    this.options = resolved
    this.description = {
      inputs: CART_POLE_INPUT_COUNT,
      outputs: resolved.outputCount,
    }
    this.initOptions = initOptions as
      | EnvironmentInitOptions<StepAgentFactory, StepAgentFactoryOptions>
      | undefined
  }

  toFactoryOptions(): CartPoleFactoryOptions {
    return { ...this.options }
  }

  evaluate(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number {
    const factory =
      this.initOptions?.createExecutionManager ?? createVanillaStepAgent
    const options = (this.initOptions?.executionManagerFactoryOptions ??
      {}) as StepAgentFactoryOptions
    const agent = factory(executor, options, context)
    return this.evaluateStepAgent(agent, context, executor)
  }

  async evaluateAsync(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): Promise<number> {
    return this.evaluate(executor, context)
  }

  evaluateStepAgent(
    agent: StepAgent,
    context?: PartialEvaluationContext,
    executor?: StaticExecutor
  ): number {
    const episodeReturns = new Float64Array(this.options.episodes)
    const simulator = new CartPole(this.options.maxEpisodeSteps)
    let totalReturn = 0
    let terminationCount = 0

    for (
      let episodeIndex = 0;
      episodeIndex < this.options.episodes;
      episodeIndex++
    ) {
      const rng = createRNG(`${this.options.seed}:episode:${episodeIndex}`)
      let observation = simulator.reset(rng)
      let episodeReturn = 0
      agent.startEpisode({
        episodeIndex,
        type: 'cartpole-v1',
        phase: 'oracle',
        metadata: { maxEpisodeSteps: this.options.maxEpisodeSteps },
      })

      for (let step = 0; step < this.options.maxEpisodeSteps; step++) {
        const targetAction = this.options.teacherTargets
          ? cartPoleTeacherAction(observation)
          : undefined
        const actionValues = agent.act(observation)
        let action: number
        try {
          action = argmax(actionValues, CART_POLE_ACTION_COUNT)
        } finally {
          releaseOutput(actionValues)
        }
        const outcome = simulator.step(action)
        episodeReturn += outcome.reward

        agent.completeStep({
          reward: outcome.reward,
          nextState: outcome.observation,
          terminated: outcome.terminated,
          truncated: outcome.truncated,
          ...(targetAction === undefined ? {} : { info: { targetAction } }),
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

    agent.finalize()
    const meanReturn = totalReturn / this.options.episodes
    if (context != null && executor != null) {
      context.recordTelemetry?.(
        executor,
        'cartpole.episodeReturns',
        Array.from(episodeReturns)
      )
      context.recordTelemetry?.(executor, 'cartpole.meanReturn', meanReturn)
      context.recordTelemetry?.(
        executor,
        'cartpole.terminationRate',
        terminationCount / this.options.episodes
      )
    }
    return meanReturn
  }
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
    throw new Error(`CartPole expected at least ${count} policy outputs`)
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
  if (!Number.isInteger(options.outputCount) || options.outputCount < 2) {
    throw new Error('CartPole output count must be an integer of at least 2')
  }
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
}
