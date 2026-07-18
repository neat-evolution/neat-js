import type {
  Environment,
  EnvironmentDescription,
} from '@neat-evolution/environment'
import type {
  EnvironmentRuntimeOptions,
  PartialEvaluationContext,
} from '@neat-evolution/evaluation-runtime'
import { finalizeLearningEvaluation } from '@neat-evolution/evaluation-runtime'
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
import { createRNG } from '@neat-evolution/utils'
import {
  CART_POLE_ACTION_COUNT,
  CART_POLE_INPUT_COUNT,
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CartPole,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
  cartPoleFitnessReward,
  cartPoleTeacherAction,
} from './CartPole.js'

export interface CartPoleFactoryOptions {
  outputCount?: number
  episodes?: number
  maxEpisodeSteps?: number
  seed?: string
  teacherTargets?: boolean
  fitnessProfile?: CartPoleFitnessProfile
  startProfile?: CartPoleStartProfile
  startSource?: 'fixed' | 'evaluation'
  normalizeFitness?: boolean
  /**
   * Adapt with the configured learner, redevelop indirect encodings, then
   * score the frozen candidate on a separate shared start minibatch. Required
   * when fitness must describe the phenotype selected or written back rather
   * than its learning trajectory.
   */
  scoreAfterLearning?: boolean
}

export interface CartPoleEnvironmentOptions {
  outputCount: number
  episodes: number
  maxEpisodeSteps: number
  seed: string
  teacherTargets: boolean
  fitnessProfile: CartPoleFitnessProfile
  startProfile: CartPoleStartProfile
  startSource: 'fixed' | 'evaluation'
  normalizeFitness: boolean
  scoreAfterLearning: boolean
}

const DEFAULT_OPTIONS: CartPoleEnvironmentOptions = {
  outputCount: CART_POLE_ACTION_COUNT,
  episodes: 8,
  maxEpisodeSteps: CART_POLE_V1_MAX_EPISODE_STEPS,
  seed: 'project-05a-cartpole-v1',
  teacherTargets: false,
  fitnessProfile: 'v1',
  startProfile: 'v1',
  startSource: 'fixed',
  normalizeFitness: false,
  scoreAfterLearning: false,
}

export class CartPoleEnvironment
  implements Environment<CartPoleFactoryOptions>
{
  public readonly description: EnvironmentDescription
  public readonly isAsync = false
  public readonly options: Readonly<CartPoleEnvironmentOptions>
  private readonly runtimeOptions:
    | EnvironmentRuntimeOptions<StepAgentFactory, StepAgentFactoryOptions>
    | undefined

  constructor(
    options: CartPoleFactoryOptions = {},
    runtimeOptions?: EnvironmentRuntimeOptions
  ) {
    const resolved: CartPoleEnvironmentOptions = {
      outputCount: options.outputCount ?? DEFAULT_OPTIONS.outputCount,
      episodes: options.episodes ?? DEFAULT_OPTIONS.episodes,
      maxEpisodeSteps:
        options.maxEpisodeSteps ?? DEFAULT_OPTIONS.maxEpisodeSteps,
      seed: options.seed ?? DEFAULT_OPTIONS.seed,
      teacherTargets: options.teacherTargets ?? DEFAULT_OPTIONS.teacherTargets,
      fitnessProfile: options.fitnessProfile ?? DEFAULT_OPTIONS.fitnessProfile,
      startProfile: options.startProfile ?? DEFAULT_OPTIONS.startProfile,
      startSource: options.startSource ?? DEFAULT_OPTIONS.startSource,
      normalizeFitness:
        options.normalizeFitness ?? DEFAULT_OPTIONS.normalizeFitness,
      scoreAfterLearning:
        options.scoreAfterLearning ?? DEFAULT_OPTIONS.scoreAfterLearning,
    }
    validateOptions(resolved)
    this.options = resolved
    this.description = {
      inputs: CART_POLE_INPUT_COUNT,
      outputs: resolved.outputCount,
    }
    this.runtimeOptions = runtimeOptions as
      | EnvironmentRuntimeOptions<StepAgentFactory, StepAgentFactoryOptions>
      | undefined
  }

  toFactoryOptions(): CartPoleFactoryOptions {
    return { ...this.options }
  }

  evaluate(
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number {
    const factory = this.runtimeOptions?.createAgent ?? createVanillaStepAgent
    const options = (this.runtimeOptions?.agentOptions ??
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
    const adaptation = this.runEpisodes(agent, context, 'adaptation', true)

    let scored = adaptation
    if (this.options.scoreAfterLearning) {
      if (executor == null || !isTrainableExecutor(executor)) {
        throw new Error(
          'CartPole post-learning scoring requires a trainable executor'
        )
      }
      const finalization = finalizeLearningEvaluation({
        executor,
        context,
        onlineAdaptationScore: this.toFitness(adaptation),
        finalizeAdaptation: () => agent.finalize(),
        scoreCandidate: (candidateExecutor) => {
          const frozenAgent = createFrozenStepAgent(agent, candidateExecutor)
          const result = this.runEpisodes(frozenAgent, context, 'score', false)
          frozenAgent.finalize()
          return { score: this.toFitness(result), result }
        },
      })
      scored = finalization.result
    } else {
      agent.finalize()
    }

    if (context != null && executor != null) {
      if (this.options.scoreAfterLearning) {
        context.recordTelemetry?.(
          executor,
          'cartpole.adaptationEpisodeReturns',
          Array.from(adaptation.episodeReturns)
        )
        context.recordTelemetry?.(
          executor,
          'cartpole.adaptationMeanReturn',
          adaptation.meanReturn
        )
        context.recordTelemetry?.(
          executor,
          'cartpole.adaptationSeedPack',
          adaptation.episodeSeeds
        )
      }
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
    context: PartialEvaluationContext | undefined,
    phase: 'adaptation' | 'score',
    includeTeacherTargets: boolean
  ): CartPoleEpisodeBatch {
    const episodeReturns = new Float64Array(this.options.episodes)
    const simulator = new CartPole(this.options.maxEpisodeSteps)
    let totalReturn = 0
    let terminationCount = 0
    const episodeSeeds: string[] = []

    for (
      let episodeIndex = 0;
      episodeIndex < this.options.episodes;
      episodeIndex++
    ) {
      const startRng = this.createStartRNG(context, phase, episodeIndex)
      episodeSeeds.push(startRng.toSeed())
      let observation = simulator.reset(startRng, this.options.startProfile)
      let episodeReturn = 0
      agent.startEpisode({
        episodeIndex,
        type: 'cartpole-v1',
        phase: phase === 'adaptation' ? 'oracle' : 'evaluation',
        metadata: { maxEpisodeSteps: this.options.maxEpisodeSteps },
      })

      for (let step = 0; step < this.options.maxEpisodeSteps; step++) {
        const targetAction =
          includeTeacherTargets && this.options.teacherTargets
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

    return {
      episodeReturns,
      meanReturn: totalReturn / this.options.episodes,
      terminationRate: terminationCount / this.options.episodes,
      episodeSeeds,
    }
  }

  private createStartRNG(
    context: PartialEvaluationContext | undefined,
    phase: 'adaptation' | 'score',
    episodeIndex: number
  ) {
    const phasePrefix = phase === 'adaptation' ? 'cartpole' : 'cartpole-score'
    return this.options.startSource === 'evaluation'
      ? (context?.rng ?? createRNG(this.options.seed)).derive(
          `${phasePrefix}-start:${episodeIndex}`
        )
      : createRNG(
          phase === 'adaptation'
            ? `${this.options.seed}:episode:${episodeIndex}`
            : `${this.options.seed}:score:episode:${episodeIndex}`
        )
  }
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
  if (options.startSource !== 'fixed' && options.startSource !== 'evaluation') {
    throw new Error('CartPole start source must be "fixed" or "evaluation"')
  }
}
