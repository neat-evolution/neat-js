import {
  Activation,
  defaultNEATConfigOptions,
  type NEATConfigOptions,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import { type AnyAlgorithm, LocalEvaluator } from '@neat-evolution/evaluator'
import {
  createReproducer,
  defaultPopulationOptions,
  type PopulationFactoryOptions,
} from '@neat-evolution/evolution'
import {
  createExperimentalNEATAlgorithm,
  type ExperimentalNEATPopulation,
  type ExperimentalPPOInheritanceArm,
  type ExperimentalPPOState,
  type ExperimentalPPOStatePolicy,
  type ExperimentalReproductionPolicy,
} from '@neat-evolution/experimental-learning-state'
import { createExecutor as createExperimentalExecutor } from '@neat-evolution/experimental-learning-state/executor'
import { createStepAgent as createExperimentalPPOAgent } from '@neat-evolution/experimental-learning-state/ppo'
import {
  defaultBackpropNEATGenomeOptions,
  type NEATContext,
  type NEATGenome,
} from '@neat-evolution/neat'
import {
  createFrozenPPOStepAgent,
  type PPOFrozenPolicyState,
  type PPOStepAgentConfig,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import {
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
} from '../asteroids/AsteroidsEnvironment.js'
import {
  ASTEROIDS_INPUT_ENCODING,
  ASTEROIDS_SCENE_INPUT_COUNT,
} from '../asteroids/AsteroidsRamScene.js'
import {
  CART_POLE_ACTION_COUNT,
  CART_POLE_INPUT_COUNT,
} from '../cartpole/CartPole.js'
import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from '../cartpole/CartPoleEnvironment.js'

export const PPO_INHERITANCE_ARMS = [
  'reset',
  'adam',
  'normalization',
  'adam-and-normalization',
] as const satisfies readonly ExperimentalPPOInheritanceArm[]

export const PPO_INHERITANCE_STAGES = [
  'exact-clone',
  'numeric-mutation',
  'ordinary-neat',
] as const

export type PPOInheritanceStage = (typeof PPO_INHERITANCE_STAGES)[number]
export type PPOInheritanceTask = 'cartpole' | 'asteroids'

export interface PPOInheritanceExperimentOptions {
  task?: PPOInheritanceTask
  arms?: readonly ExperimentalPPOInheritanceArm[]
  stage?: PPOInheritanceStage
  seed?: string
  generations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  learningRate?: number
  epochs?: number
  minibatchSize?: number
  batchTransitions?: number
  rolloutLength?: number
  /** Mechanical-only override; efficacy arms use Lamarckian inheritance. */
  learningInheritance?: 'lamarckian' | 'baldwinian'
}

export interface PPOInheritanceGenerationResult {
  generation: number
  bestFitness: number
  meanFitness: number
  transitions: number
  cumulativeTransitions: number
  optimizerSlots: number
  observationSamples: number
  durableStateGenomes: number
  elapsedMs: number
}

export interface PPOInheritanceArmResult {
  arm: ExperimentalPPOInheritanceArm
  generations: PPOInheritanceGenerationResult[]
  selectionFitness: number
  heldOutFitness: number
  fitnessTransitionAUC: number
  totalTransitions: number
  elapsedMs: number
}

export interface PPOInheritanceExperimentResult {
  task: PPOInheritanceTask
  stage: PPOInheritanceStage
  seed: string
  populationSize: number
  initialMutations: number
  arms: PPOInheritanceArmResult[]
  identicalInitialPopulation: boolean
  inputContract: string
}

interface ResolvedTask {
  actionCount: number
  inputCount: number
  signature: string
  inputContract: string
  createEnvironment(
    options: CommonEnvironmentOptions,
    runtime?: ConstructorParameters<typeof CartPoleEnvironment>[1]
  ): Environment<CartPoleFactoryOptions | AsteroidsFactoryOptions>
}

interface CommonEnvironmentOptions {
  episodes: number
  maxEpisodeSteps: number
  seed: string
  scoreAfterLearning: boolean
}

type ExperimentalPopulationFactoryOptions = PopulationFactoryOptions<
  NEATContext['Config']['Data'],
  NEATContext['State']['Data'],
  NEATContext['Node']['HiddenData'],
  NEATContext['Link']['Data'],
  NEATContext['Genome']['FactoryOptions'],
  NEATContext['Genome']['Options']
>

interface TelemetrySummary {
  transitions: number
  optimizerSlots: number
  observationSamples: number
}

export async function runPPOInheritanceExperiment(
  options: PPOInheritanceExperimentOptions = {}
): Promise<PPOInheritanceExperimentResult> {
  const taskName = options.task ?? 'cartpole'
  const task = resolveTask(taskName)
  const seed = options.seed ?? `project-16:${taskName}`
  const stage = options.stage ?? 'exact-clone'
  const arms = options.arms ?? PPO_INHERITANCE_ARMS
  const populationSize = options.populationSize ?? 8
  const initialMutations = options.initialMutations ?? 40
  const generations = options.generations ?? 2
  const episodes = options.episodes ?? (taskName === 'asteroids' ? 2 : 4)
  const testEpisodes =
    options.testEpisodes ?? (taskName === 'asteroids' ? 4 : 20)
  const maxEpisodeSteps =
    options.maxEpisodeSteps ?? (taskName === 'asteroids' ? 512 : 256)
  validateOptions({
    arms,
    populationSize,
    initialMutations,
    generations,
    episodes,
    testEpisodes,
    maxEpisodeSteps,
  })

  const ppoConfig = createPPOConfig(task, {
    ...options,
    episodes,
    maxEpisodeSteps,
  })
  const initialPopulation = await createPrimedPopulation({
    task,
    seed,
    populationSize,
    initialMutations,
  })
  const initialSignature = populationSignature(initialPopulation)
  const results: PPOInheritanceArmResult[] = []
  let identicalInitialPopulation = true

  for (const arm of arms) {
    const result = await runArm({
      arm,
      stage,
      task,
      seed,
      populationSize,
      generations,
      episodes,
      testEpisodes,
      maxEpisodeSteps,
      ppoConfig,
      learningInheritance: options.learningInheritance ?? 'lamarckian',
      initialPopulation: structuredClone(initialPopulation),
    })
    identicalInitialPopulation &&=
      result.initialPopulationSignature === initialSignature
    results.push(result.result)
  }

  return {
    task: taskName,
    stage,
    seed,
    populationSize,
    initialMutations,
    arms: results,
    identicalInitialPopulation,
    inputContract: task.inputContract,
  }
}

interface ArmOptions {
  arm: ExperimentalPPOInheritanceArm
  stage: PPOInheritanceStage
  task: ResolvedTask
  seed: string
  populationSize: number
  generations: number
  episodes: number
  testEpisodes: number
  maxEpisodeSteps: number
  ppoConfig: PPOStepAgentConfig
  learningInheritance: 'lamarckian' | 'baldwinian'
  initialPopulation: ExperimentalPopulationFactoryOptions
}

async function runArm(options: ArmOptions): Promise<{
  result: PPOInheritanceArmResult
  initialPopulationSignature: string
}> {
  const reproduction = reproductionPolicy(options.stage)
  const algorithm = createExperimentalNEATAlgorithm({ reproduction })
  const statePolicy: ExperimentalPPOStatePolicy = {
    arm: options.arm,
    taskInterfaceSignature: options.task.signature,
  }
  const environment = options.task.createEnvironment(
    {
      episodes: options.episodes,
      maxEpisodeSteps: options.maxEpisodeSteps,
      seed: options.seed,
      scoreAfterLearning: true,
    },
    {
      createAgent: createExperimentalPPOAgent,
      agentOptions: {
        config: options.ppoConfig,
        inheritance: options.learningInheritance,
        experimentalState: statePolicy,
      },
    }
  )
  const evaluator = new LocalEvaluator(
    algorithm as unknown as AnyAlgorithm,
    environment,
    {
      schedule: new IndependentEvaluationSchedule({ seedMode: 'shared' }),
      runtimeConfig: {
        executorModuleSpecifier:
          '@neat-evolution/experimental-learning-state/executor',
      },
    }
  )
  const population = algorithm.createPopulation(
    createReproducer as never,
    evaluator,
    { neat: configForStage(options.stage) },
    populationOptions(options.populationSize, options.stage),
    policyGenomeOptions(options.task.actionCount, options.stage),
    options.initialPopulation
  )
  const initialPopulationSignature = populationSignature(
    population.toFactoryOptions()
  )
  const startedAt = performance.now()
  let cumulativeTransitions = 0
  const generationResults: PPOInheritanceGenerationResult[] = []

  for (let generation = 0; generation <= options.generations; generation++) {
    if (generation > 0) {
      await population.evolve(
        createRNG(`${options.seed}:reproduction:${generation}`)
      )
    }
    await population.evaluate(
      createRNG(`${options.seed}:evaluation:${generation}`)
    )
    const telemetry = summarizeTelemetry(population, evaluator)
    cumulativeTransitions += telemetry.transitions
    generationResults.push({
      generation,
      bestFitness: requiredFitness(population.best()?.fitness),
      meanFitness: meanFitness(population),
      transitions: telemetry.transitions,
      cumulativeTransitions,
      optimizerSlots: telemetry.optimizerSlots,
      observationSamples: telemetry.observationSamples,
      durableStateGenomes: countDurableStateGenomes(population),
      elapsedMs: performance.now() - startedAt,
    })
  }

  const champion = population.best()
  if (champion == null)
    throw new Error('Experimental population has no champion')
  const heldOutFitness = await evaluateHeldOut(
    options.task,
    algorithm,
    champion.genome as NEATGenome,
    options.testEpisodes,
    options.maxEpisodeSteps,
    `${options.seed}:held-out`,
    options.ppoConfig,
    statePolicy
  )
  const last = generationResults.at(-1)
  if (last == null) throw new Error('Experimental run has no generation result')

  return {
    initialPopulationSignature,
    result: {
      arm: options.arm,
      generations: generationResults,
      selectionFitness: last.bestFitness,
      heldOutFitness,
      fitnessTransitionAUC: transitionAUC(generationResults),
      totalTransitions: cumulativeTransitions,
      elapsedMs: performance.now() - startedAt,
    },
  }
}

async function createPrimedPopulation(options: {
  task: ResolvedTask
  seed: string
  populationSize: number
  initialMutations: number
}): Promise<ExperimentalPopulationFactoryOptions> {
  const algorithm = createExperimentalNEATAlgorithm({
    reproduction: { optimizerMutation: 'retain' },
  })
  const environment = options.task.createEnvironment({
    episodes: 1,
    maxEpisodeSteps: 1,
    seed: options.seed,
    scoreAfterLearning: false,
  })
  const evaluator = new LocalEvaluator(
    algorithm as unknown as AnyAlgorithm,
    environment
  )
  const population = algorithm.createPopulation(
    createReproducer as never,
    evaluator,
    { neat: defaultNEATConfigOptions },
    populationOptions(options.populationSize, 'ordinary-neat'),
    policyGenomeOptions(options.task.actionCount, 'ordinary-neat')
  )
  for (let pass = 0; pass < options.initialMutations; pass++) {
    await population.mutate(createRNG(`${options.seed}:priming:${pass}`))
  }
  return population.toFactoryOptions()
}

function policyGenomeOptions(actionCount: number, stage: PPOInheritanceStage) {
  return {
    ...defaultBackpropNEATGenomeOptions,
    mutateHiddenBiasProbability:
      stage === 'exact-clone'
        ? 0
        : (defaultBackpropNEATGenomeOptions.mutateHiddenBiasProbability ?? 0),
    mutateOutputBiasProbability:
      stage === 'exact-clone'
        ? 0
        : (defaultBackpropNEATGenomeOptions.mutateOutputBiasProbability ?? 0),
    hiddenActivation: Activation.Tanh,
    outputActivation: [
      [actionCount, Activation.Softmax],
      [1, Activation.Linear],
    ] as const,
  }
}

function configForStage(stage: PPOInheritanceStage): NEATConfigOptions {
  if (stage === 'ordinary-neat') return { ...defaultNEATConfigOptions }
  return {
    ...defaultNEATConfigOptions,
    addNodeProbability: 0,
    addLinkProbability: 0,
    removeNodeProbability: 0,
    removeLinkProbability: 0,
    mutateLinkWeightProbability: stage === 'numeric-mutation' ? 0.9 : 0,
  }
}

function populationOptions(populationSize: number, stage: PPOInheritanceStage) {
  return {
    ...defaultPopulationOptions,
    populationSize,
    asexualReproductionProbability: stage === 'ordinary-neat' ? 0.25 : 1,
    interspeciesReproductionProbability: 0,
  }
}

function reproductionPolicy(
  stage: PPOInheritanceStage
): ExperimentalReproductionPolicy {
  return {
    optimizerMutation: stage === 'numeric-mutation' ? 'decay' : 'retain',
    ...(stage === 'numeric-mutation' ? { momentDecay: 0.5 } : {}),
    optimizerCrossover: 'random-parent',
    normalizerCrossover: 'random-parent',
  }
}

function createPPOConfig(
  task: ResolvedTask,
  options: PPOInheritanceExperimentOptions & {
    episodes: number
    maxEpisodeSteps: number
  }
): PPOStepAgentConfig {
  const maximumTransitions = options.episodes * options.maxEpisodeSteps
  const batchTransitions =
    options.batchTransitions ?? Math.min(256, maximumTransitions)
  return {
    optimizer: {
      kind: 'adam',
      learningRate: options.learningRate ?? 0.0003,
    },
    policy: { kind: 'categorical', categories: task.actionCount },
    discountFactor: 0.99,
    gaeLambda: 0.95,
    clipRange: task.actionCount > 2 ? 0.1 : 0.2,
    entropyCoefficient: 0.01,
    valueLossCoefficient: 0.5,
    valueClipRange: task.actionCount > 2 ? 0.1 : 0.2,
    targetKL: task.actionCount > 2 ? 0.02 : 0.03,
    normalizeAdvantages: true,
    normalization: {
      observations: { clip: 10, epsilon: 1e-8 },
      rewards: { clip: 10, epsilon: 1e-8 },
    },
    minibatchSize: options.minibatchSize ?? Math.min(64, batchTransitions),
    epochs: options.epochs ?? 4,
    trajectoryConfig: {
      rolloutLength:
        options.rolloutLength ?? Math.min(128, options.maxEpisodeSteps),
      batchTransitions,
    },
  }
}

async function evaluateHeldOut(
  task: ResolvedTask,
  algorithm: ReturnType<typeof createExperimentalNEATAlgorithm>,
  genome: NEATGenome,
  episodes: number,
  maxEpisodeSteps: number,
  seed: string,
  ppoConfig: PPOStepAgentConfig,
  statePolicy: ExperimentalPPOStatePolicy
): Promise<number> {
  const experimental = genome as unknown as {
    getExperimentalPPOState(): ExperimentalPPOState | undefined
  }
  const state = experimental.getExperimentalPPOState()
  const phenotype = algorithm.createPhenotype(genome)
  const executor = createExperimentalExecutor(phenotype)
  const frozenState: PPOFrozenPolicyState = {
    version: 1,
    policy: structuredClone(ppoConfig.policy),
    ...((statePolicy.arm === 'normalization' ||
      statePolicy.arm === 'adam-and-normalization') &&
    state?.observationMoments != null
      ? {
          observationNormalization: { clip: 10, epsilon: 1e-8 },
          observationMoments: state.observationMoments,
        }
      : {}),
  }
  const environment = task.createEnvironment(
    { episodes, maxEpisodeSteps, seed, scoreAfterLearning: false },
    {
      createAgent: () => createFrozenPPOStepAgent(executor, frozenState),
      agentOptions: {},
    }
  )
  const context = { rng: createRNG(`${seed}:policy`) }
  return environment.isAsync
    ? await environment.evaluateAsync(executor, context)
    : environment.evaluate(executor, context)
}

function summarizeTelemetry(
  population: ExperimentalNEATPopulation,
  evaluator: LocalEvaluator<CartPoleFactoryOptions | AsteroidsFactoryOptions>
): TelemetrySummary {
  let transitions = 0
  let optimizerSlots = 0
  let observationSamples = 0
  for (const organism of population.organismValues()) {
    for (const record of evaluator.getTelemetry(organism.genome as never) ??
      []) {
      const count = record.values['experimental-ppo-transitions']
      if (typeof count === 'number') transitions += count
      const state = record.values['experimental-ppo-state']
      if (typeof state !== 'object' || state === null) continue
      if (
        'optimizerSlots' in state &&
        typeof state.optimizerSlots === 'number'
      ) {
        optimizerSlots += state.optimizerSlots
      }
      if (
        'observationSamples' in state &&
        typeof state.observationSamples === 'number'
      ) {
        observationSamples += state.observationSamples
      }
    }
  }
  return { transitions, optimizerSlots, observationSamples }
}

function countDurableStateGenomes(
  population: ExperimentalNEATPopulation
): number {
  let count = 0
  for (const organism of population.organismValues()) {
    const genome = organism.genome as unknown as {
      getExperimentalPPOState(): ExperimentalPPOState | undefined
    }
    if (genome.getExperimentalPPOState() != null) count++
  }
  return count
}

function meanFitness(population: ExperimentalNEATPopulation): number {
  let sum = 0
  let count = 0
  for (const organism of population.organismValues()) {
    sum += requiredFitness(organism.fitness)
    count++
  }
  if (count === 0) throw new Error('Experimental population is empty')
  return sum / count
}

function requiredFitness(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) {
    throw new Error('Experimental fitness is missing or non-finite')
  }
  return value
}

function transitionAUC(
  generations: readonly PPOInheritanceGenerationResult[]
): number {
  let area = 0
  let previousTransitions = 0
  let previousFitness = generations[0]?.bestFitness ?? 0
  for (const generation of generations) {
    const width = generation.cumulativeTransitions - previousTransitions
    area += width * (previousFitness + generation.bestFitness) * 0.5
    previousTransitions = generation.cumulativeTransitions
    previousFitness = generation.bestFitness
  }
  return previousTransitions === 0 ? 0 : area / previousTransitions
}

function populationSignature(
  factoryOptions: ExperimentalPopulationFactoryOptions
): string {
  return JSON.stringify(factoryOptions)
}

function resolveTask(task: PPOInheritanceTask): ResolvedTask {
  if (task === 'cartpole') {
    return {
      actionCount: CART_POLE_ACTION_COUNT,
      inputCount: CART_POLE_INPUT_COUNT,
      signature: `cartpole-v1/${CART_POLE_INPUT_COUNT}/${CART_POLE_ACTION_COUNT}`,
      inputContract: 'CartPole-v1 four-value observation',
      createEnvironment(options, runtime) {
        return new CartPoleEnvironment(
          {
            ...options,
            outputCount: CART_POLE_ACTION_COUNT + 1,
            startSource: 'evaluation',
            normalizeFitness: true,
          },
          runtime
        ) as Environment<CartPoleFactoryOptions | AsteroidsFactoryOptions>
      },
    }
  }
  return {
    actionCount: ASTEROIDS_ACTION_COUNT,
    inputCount: ASTEROIDS_SCENE_INPUT_COUNT,
    signature: `asteroids/${ASTEROIDS_INPUT_ENCODING}/${ASTEROIDS_SCENE_INPUT_COUNT}/${ASTEROIDS_ACTION_COUNT}`,
    inputContract: ASTEROIDS_INPUT_ENCODING,
    createEnvironment(options, runtime) {
      return new AsteroidsEnvironment(
        {
          ...options,
          outputCount: ASTEROIDS_ACTION_COUNT + 1,
          normalizeFitness: true,
        },
        runtime
      ) as Environment<CartPoleFactoryOptions | AsteroidsFactoryOptions>
    },
  }
}

function validateOptions(options: {
  arms: readonly ExperimentalPPOInheritanceArm[]
  populationSize: number
  initialMutations: number
  generations: number
  episodes: number
  testEpisodes: number
  maxEpisodeSteps: number
}): void {
  if (options.arms.length === 0) throw new Error('At least one arm is required')
  const numericBudgets = {
    populationSize: options.populationSize,
    initialMutations: options.initialMutations,
    generations: options.generations,
    episodes: options.episodes,
    testEpisodes: options.testEpisodes,
    maxEpisodeSteps: options.maxEpisodeSteps,
  }
  for (const [name, value] of Object.entries(numericBudgets)) {
    const minimum =
      name === 'initialMutations' || name === 'generations' ? 0 : 1
    if (!Number.isInteger(value) || value < minimum) {
      throw new Error(`${name} has an invalid experimental budget`)
    }
  }
}
