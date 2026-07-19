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
  asteroidsFitnessToReturn,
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
export type PPOInheritanceStudyPhase =
  | 'mechanical'
  | 'discovery'
  | 'confirmation'

export interface PPOInheritanceExperimentOptions {
  task?: PPOInheritanceTask
  arms?: readonly ExperimentalPPOInheritanceArm[]
  stage?: PPOInheritanceStage
  seed?: string
  generations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  validationEpisodes?: number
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
  validationFitness: number
  validationRawReturn: number
  transitions: number
  cumulativeTransitions: number
  learnerUpdates: number
  learnerSamples: number
  inheritedOptimizerSlots: number
  inheritedOptimizerUpdateStep: number
  inheritedObservationSamples: number
  inheritedRewardSamples: number
  optimizerSlots: number
  observationSamples: number
  rewardSamples: number
  serializedStateBytes: number
  durableExperimentalStateGenomes: number
  durableInferenceTransformGenomes: number
  durableOptimizerStateGenomes: number
  durableLearningNormalizationStateGenomes: number
  elapsedMs: number
}

export interface PPOInheritanceArmResult {
  arm: ExperimentalPPOInheritanceArm
  generations: PPOInheritanceGenerationResult[]
  selectionFitness: number
  validationSelectionFitness: number
  validationSelectionRawReturn: number
  validationSelectionGeneration: number
  reproducedValidationFitness: number
  selectedCandidateReproduced: boolean
  heldOutFitness: number
  heldOutRawReturn: number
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
  identicalGenerationZero: boolean
  inputContract: string
}

export interface PPOInheritanceStudyOptions
  extends PPOInheritanceExperimentOptions {
  phase?: PPOInheritanceStudyPhase
  runCount?: number
  bootstrapSamples?: number
}

export interface PPOInheritancePairedEffect {
  arm: Exclude<ExperimentalPPOInheritanceArm, 'reset'>
  completedPairs: number
  meanValidationAUCDifference: number
  medianValidationAUCRelativeDifference: number
  validationAUCDifference95: readonly [number, number]
  meanHeldOutRawReturnDifference: number
}

export interface PPOInheritanceStudyResult {
  phase: PPOInheritanceStudyPhase
  baseSeed: string
  requestedRuns: number
  completedRuns: number
  failedRuns: number
  runs: Array<
    | {
        index: number
        seed: string
        status: 'completed'
        result: PPOInheritanceExperimentResult
      }
    | { index: number; seed: string; status: 'failed'; error: string }
  >
  pairedEffects: PPOInheritancePairedEffect[]
  recommendation: 'insufficient-evidence' | 'no-go' | 'narrow-go'
  candidateArm: Exclude<ExperimentalPPOInheritanceArm, 'reset'> | null
  parityPassed: boolean
  candidateReproductionPassed: boolean
}

interface ResolvedTask {
  actionCount: number
  inputCount: number
  signature: string
  inputContract: string
  fitnessToRaw(fitness: number, maxEpisodeSteps: number): number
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
  learnerUpdates: number
  learnerSamples: number
  inheritedOptimizerSlots: number
  inheritedOptimizerUpdateStep: number
  inheritedObservationSamples: number
  inheritedRewardSamples: number
  optimizerSlots: number
  observationSamples: number
  rewardSamples: number
  serializedStateBytes: number
}

export async function runPPOInheritanceExperiment(
  options: PPOInheritanceExperimentOptions = {}
): Promise<PPOInheritanceExperimentResult> {
  const taskName = options.task ?? 'cartpole'
  const task = resolveTask(taskName)
  const seed = options.seed ?? `project-27:${taskName}`
  const stage = options.stage ?? 'exact-clone'
  const arms = options.arms ?? PPO_INHERITANCE_ARMS
  const populationSize = options.populationSize ?? 8
  const initialMutations = options.initialMutations ?? 40
  const generations = options.generations ?? 2
  const episodes = options.episodes ?? (taskName === 'asteroids' ? 2 : 4)
  const validationEpisodes =
    options.validationEpisodes ?? (taskName === 'asteroids' ? 4 : 20)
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
    validationEpisodes,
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
      validationEpisodes,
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
    identicalGenerationZero: generationZeroSignaturesMatch(results),
    inputContract: task.inputContract,
  }
}

export async function runPPOInheritanceStudy(
  options: PPOInheritanceStudyOptions = {}
): Promise<PPOInheritanceStudyResult> {
  const phase = options.phase ?? 'mechanical'
  const requestedRuns =
    options.runCount ??
    (phase === 'discovery' ? 10 : phase === 'confirmation' ? 20 : 1)
  if (!Number.isSafeInteger(requestedRuns) || requestedRuns <= 0) {
    throw new Error('PPO inheritance study runs must be a positive integer')
  }
  const bootstrapSamples = options.bootstrapSamples ?? 2_000
  if (!Number.isSafeInteger(bootstrapSamples) || bootstrapSamples <= 0) {
    throw new Error(
      'PPO inheritance bootstrap samples must be a positive integer'
    )
  }
  const arms = options.arms ?? PPO_INHERITANCE_ARMS
  if (!arms.includes('reset')) {
    throw new Error('Paired PPO inheritance study requires the reset arm')
  }
  const uniqueArms = new Set(arms)
  if (uniqueArms.size !== arms.length) {
    throw new Error('Paired PPO inheritance study arms must be unique')
  }
  const stage = options.stage ?? 'exact-clone'
  if (phase !== 'mechanical' && stage !== 'exact-clone') {
    throw new Error(
      'Discovery and confirmation are valid only for the exact-clone stage'
    )
  }
  if (
    phase === 'discovery' &&
    (arms.length !== PPO_INHERITANCE_ARMS.length ||
      PPO_INHERITANCE_ARMS.some((arm) => !arms.includes(arm)))
  ) {
    throw new Error('Discovery requires all four PPO inheritance arms')
  }
  if (phase === 'confirmation' && arms.length !== 2) {
    throw new Error(
      'Confirmation requires reset and exactly one nominated treatment arm'
    )
  }
  const baseSeed = options.seed ?? `project-27:${options.task ?? 'asteroids'}`
  const runs: PPOInheritanceStudyResult['runs'] = []
  for (let index = 0; index < requestedRuns; index++) {
    const seed = requestedRuns === 1 ? baseSeed : `${baseSeed}:run:${index}`
    try {
      const result = await runPPOInheritanceExperiment({
        ...options,
        arms,
        seed,
      })
      runs.push({ index, seed, status: 'completed', result })
    } catch (error) {
      runs.push({
        index,
        seed,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  const completed = runs.flatMap((run) =>
    run.status === 'completed' ? [run.result] : []
  )
  const pairedEffects = createPairedEffects(
    completed,
    bootstrapSamples,
    baseSeed
  )
  const parityPassed =
    completed.length === requestedRuns &&
    completed.every(
      (run) => run.identicalInitialPopulation && run.identicalGenerationZero
    )
  const candidateReproductionPassed = completed.every((run) =>
    run.arms.every((arm) => arm.selectedCandidateReproduced)
  )
  const decision = decideStudy(
    phase,
    requestedRuns,
    parityPassed && candidateReproductionPassed,
    pairedEffects
  )
  return {
    phase,
    baseSeed,
    requestedRuns,
    completedRuns: completed.length,
    failedRuns: requestedRuns - completed.length,
    runs,
    pairedEffects,
    recommendation: decision.recommendation,
    candidateArm: decision.candidateArm,
    parityPassed,
    candidateReproductionPassed,
  }
}

function createPairedEffects(
  runs: readonly PPOInheritanceExperimentResult[],
  bootstrapSamples: number,
  seed: string
): PPOInheritancePairedEffect[] {
  const effects: PPOInheritancePairedEffect[] = []
  for (const arm of PPO_INHERITANCE_ARMS) {
    if (arm === 'reset') continue
    const pairs = runs.flatMap((run) => {
      const reset = run.arms.find((result) => result.arm === 'reset')
      const inherited = run.arms.find((result) => result.arm === arm)
      return reset == null || inherited == null ? [] : [{ reset, inherited }]
    })
    if (pairs.length === 0) continue
    const aucDifferences = pairs.map(
      ({ reset, inherited }) =>
        inherited.fitnessTransitionAUC - reset.fitnessTransitionAUC
    )
    const relativeDifferences = pairs.map(({ reset, inherited }) =>
      reset.fitnessTransitionAUC === 0
        ? 0
        : (inherited.fitnessTransitionAUC - reset.fitnessTransitionAUC) /
          Math.abs(reset.fitnessTransitionAUC)
    )
    const heldOutDifferences = pairs.map(
      ({ reset, inherited }) =>
        inherited.heldOutRawReturn - reset.heldOutRawReturn
    )
    effects.push({
      arm,
      completedPairs: pairs.length,
      meanValidationAUCDifference: mean(aucDifferences),
      medianValidationAUCRelativeDifference: median(relativeDifferences),
      validationAUCDifference95: bootstrapMeanInterval(
        aucDifferences,
        bootstrapSamples,
        `${seed}:${arm}:validation-auc`
      ),
      meanHeldOutRawReturnDifference: mean(heldOutDifferences),
    })
  }
  return effects
}

function decideStudy(
  phase: PPOInheritanceStudyPhase,
  requestedRuns: number,
  parityPassed: boolean,
  effects: readonly PPOInheritancePairedEffect[]
): {
  recommendation: PPOInheritanceStudyResult['recommendation']
  candidateArm: PPOInheritanceStudyResult['candidateArm']
} {
  if (!parityPassed) {
    return { recommendation: 'insufficient-evidence', candidateArm: null }
  }
  const minimumRuns = phase === 'discovery' ? 10 : 20
  if (phase === 'mechanical' || requestedRuns < minimumRuns) {
    return { recommendation: 'insufficient-evidence', candidateArm: null }
  }
  const ranked = [...effects].sort(
    (left, right) =>
      right.meanValidationAUCDifference - left.meanValidationAUCDifference
  )
  const candidate = ranked[0]
  if (candidate == null || candidate.meanValidationAUCDifference <= 0) {
    return { recommendation: 'no-go', candidateArm: null }
  }
  if (phase === 'discovery') {
    return {
      recommendation: 'insufficient-evidence',
      candidateArm: candidate.arm,
    }
  }
  const [lowerBound] = candidate.validationAUCDifference95
  const passed =
    lowerBound > 0 &&
    candidate.medianValidationAUCRelativeDifference >= 0.1 &&
    candidate.meanHeldOutRawReturnDifference > 0
  return passed
    ? { recommendation: 'narrow-go', candidateArm: candidate.arm }
    : { recommendation: 'no-go', candidateArm: null }
}

function bootstrapMeanInterval(
  values: readonly number[],
  samples: number,
  seed: string
): readonly [number, number] {
  if (values.length === 0) return [0, 0]
  const rng = createRNG(seed)
  const means = new Float64Array(samples)
  for (let sample = 0; sample < samples; sample++) {
    let sum = 0
    for (let index = 0; index < values.length; index++) {
      sum += values[rng.genIntRange(0, values.length)] as number
    }
    means[sample] = sum / values.length
  }
  means.sort()
  return [quantile(means, 0.025), quantile(means, 0.975)]
}

function quantile(values: Float64Array, probability: number): number {
  if (values.length === 0) return 0
  const position = (values.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const lowerValue = values[lower] as number
  const upperValue = values[upper] as number
  return lowerValue + (upperValue - lowerValue) * (position - lower)
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const right = sorted[middle] as number
  if (sorted.length % 2 !== 0) return right
  const left = sorted[middle - 1] as number
  return (left + right) / 2
}

interface ArmOptions {
  arm: ExperimentalPPOInheritanceArm
  stage: PPOInheritanceStage
  task: ResolvedTask
  seed: string
  populationSize: number
  generations: number
  episodes: number
  validationEpisodes: number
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
  const validationCandidates: Array<{
    generation: PPOInheritanceGenerationResult
    genome: NEATGenome
  }> = []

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
    const champion = population.best()
    if (champion == null) {
      throw new Error('Experimental population has no generation champion')
    }
    const validationFitness = await evaluateFrozen(
      options.task,
      algorithm,
      champion.genome as NEATGenome,
      options.validationEpisodes,
      options.maxEpisodeSteps,
      `${options.seed}:validation`,
      options.ppoConfig
    )
    const generationResult: PPOInheritanceGenerationResult = {
      generation,
      bestFitness: requiredFitness(champion.fitness),
      meanFitness: meanFitness(population),
      validationFitness,
      validationRawReturn: options.task.fitnessToRaw(
        validationFitness,
        options.maxEpisodeSteps
      ),
      transitions: telemetry.transitions,
      cumulativeTransitions,
      learnerUpdates: telemetry.learnerUpdates,
      learnerSamples: telemetry.learnerSamples,
      inheritedOptimizerSlots: telemetry.inheritedOptimizerSlots,
      inheritedOptimizerUpdateStep: telemetry.inheritedOptimizerUpdateStep,
      inheritedObservationSamples: telemetry.inheritedObservationSamples,
      inheritedRewardSamples: telemetry.inheritedRewardSamples,
      optimizerSlots: telemetry.optimizerSlots,
      observationSamples: telemetry.observationSamples,
      rewardSamples: telemetry.rewardSamples,
      serializedStateBytes: telemetry.serializedStateBytes,
      ...countDurableStateGenomes(population),
      elapsedMs: performance.now() - startedAt,
    }
    generationResults.push(generationResult)
    validationCandidates.push({
      generation: generationResult,
      genome: champion.genome.clone() as NEATGenome,
    })
  }

  validationCandidates.sort((left, right) => {
    const difference =
      right.generation.validationFitness - left.generation.validationFitness
    if (difference !== 0) return difference
    return left.generation.generation - right.generation.generation
  })
  const selected = validationCandidates[0]
  if (selected == null) {
    throw new Error('Experimental run has no validation candidate')
  }
  const reproducedValidationFitness = await evaluateFrozen(
    options.task,
    algorithm,
    selected.genome,
    options.validationEpisodes,
    options.maxEpisodeSteps,
    `${options.seed}:validation`,
    options.ppoConfig
  )
  const selectedCandidateReproduced =
    reproducedValidationFitness === selected.generation.validationFitness
  const heldOutFitness = await evaluateFrozen(
    options.task,
    algorithm,
    selected.genome,
    options.testEpisodes,
    options.maxEpisodeSteps,
    `${options.seed}:held-out`,
    options.ppoConfig
  )

  return {
    initialPopulationSignature,
    result: {
      arm: options.arm,
      generations: generationResults,
      selectionFitness: selected.generation.bestFitness,
      validationSelectionFitness: selected.generation.validationFitness,
      validationSelectionRawReturn: selected.generation.validationRawReturn,
      validationSelectionGeneration: selected.generation.generation,
      reproducedValidationFitness,
      selectedCandidateReproduced,
      heldOutFitness,
      heldOutRawReturn: options.task.fitnessToRaw(
        heldOutFitness,
        options.maxEpisodeSteps
      ),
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

async function evaluateFrozen(
  task: ResolvedTask,
  algorithm: ReturnType<typeof createExperimentalNEATAlgorithm>,
  genome: NEATGenome,
  episodes: number,
  maxEpisodeSteps: number,
  seed: string,
  ppoConfig: PPOStepAgentConfig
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
    ...(state?.observationMoments != null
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
  let learnerUpdates = 0
  let learnerSamples = 0
  let inheritedOptimizerSlots = 0
  let inheritedOptimizerUpdateStep = 0
  let inheritedObservationSamples = 0
  let inheritedRewardSamples = 0
  let optimizerSlots = 0
  let observationSamples = 0
  let rewardSamples = 0
  let serializedStateBytes = 0
  for (const organism of population.organismValues()) {
    for (const record of evaluator.getTelemetry(organism.genome as never) ??
      []) {
      const count = record.values['experimental-ppo-transitions']
      if (typeof count === 'number') transitions += count
      const initial = record.values['experimental-ppo-initial-state']
      if (typeof initial === 'object' && initial !== null) {
        inheritedOptimizerSlots += numericField(initial, 'optimizerSlots')
        inheritedOptimizerUpdateStep = Math.max(
          inheritedOptimizerUpdateStep,
          numericField(initial, 'optimizerUpdateStep')
        )
        inheritedObservationSamples += numericField(
          initial,
          'observationSamples'
        )
        inheritedRewardSamples += numericField(initial, 'rewardSamples')
      }
      const learner = record.values['ppo-learner-summary']
      if (typeof learner === 'object' && learner !== null) {
        learnerUpdates += numericField(learner, 'updates')
        learnerSamples += numericField(learner, 'samples')
      }
      const state = record.values['experimental-ppo-state']
      if (typeof state !== 'object' || state === null) continue
      optimizerSlots += numericField(state, 'optimizerSlots')
      observationSamples += numericField(state, 'observationSamples')
      rewardSamples += numericField(state, 'rewardSamples')
      serializedStateBytes += numericField(state, 'serializedBytes')
    }
  }
  return {
    transitions,
    learnerUpdates,
    learnerSamples,
    inheritedOptimizerSlots,
    inheritedOptimizerUpdateStep,
    inheritedObservationSamples,
    inheritedRewardSamples,
    optimizerSlots,
    observationSamples,
    rewardSamples,
    serializedStateBytes,
  }
}

function countDurableStateGenomes(population: ExperimentalNEATPopulation): {
  durableExperimentalStateGenomes: number
  durableInferenceTransformGenomes: number
  durableOptimizerStateGenomes: number
  durableLearningNormalizationStateGenomes: number
} {
  let durableExperimentalStateGenomes = 0
  let durableInferenceTransformGenomes = 0
  let durableOptimizerStateGenomes = 0
  let durableLearningNormalizationStateGenomes = 0
  for (const organism of population.organismValues()) {
    const genome = organism.genome as unknown as {
      getExperimentalPPOState(): ExperimentalPPOState | undefined
    }
    const state = genome.getExperimentalPPOState()
    if (state == null) continue
    durableExperimentalStateGenomes++
    if (state.observationMoments != null) durableInferenceTransformGenomes++
    if (state.optimizer != null) durableOptimizerStateGenomes++
    if (state.rewardReturnMoments != null) {
      durableLearningNormalizationStateGenomes++
    }
  }
  return {
    durableExperimentalStateGenomes,
    durableInferenceTransformGenomes,
    durableOptimizerStateGenomes,
    durableLearningNormalizationStateGenomes,
  }
}

function numericField(value: object, key: string): number {
  if (!(key in value)) return 0
  const field = (value as Record<string, unknown>)[key]
  return typeof field === 'number' && Number.isFinite(field) ? field : 0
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
  let previousFitness = generations[0]?.validationFitness ?? 0
  for (const generation of generations) {
    const width = generation.cumulativeTransitions - previousTransitions
    area += width * (previousFitness + generation.validationFitness) * 0.5
    previousTransitions = generation.cumulativeTransitions
    previousFitness = generation.validationFitness
  }
  return previousTransitions === 0 ? 0 : area / previousTransitions
}

function populationSignature(
  factoryOptions: ExperimentalPopulationFactoryOptions
): string {
  return JSON.stringify(factoryOptions)
}

function generationZeroSignaturesMatch(
  results: readonly PPOInheritanceArmResult[]
): boolean {
  const signatures = results.map((result) => {
    const generation = result.generations[0]
    if (generation == null) return 'missing'
    return JSON.stringify({
      bestFitness: generation.bestFitness,
      meanFitness: generation.meanFitness,
      validationFitness: generation.validationFitness,
      transitions: generation.transitions,
      learnerUpdates: generation.learnerUpdates,
      learnerSamples: generation.learnerSamples,
    })
  })
  const expected = signatures[0]
  return expected != null && signatures.every((value) => value === expected)
}

function resolveTask(task: PPOInheritanceTask): ResolvedTask {
  if (task === 'cartpole') {
    return {
      actionCount: CART_POLE_ACTION_COUNT,
      inputCount: CART_POLE_INPUT_COUNT,
      signature: `cartpole-v1/${CART_POLE_INPUT_COUNT}/${CART_POLE_ACTION_COUNT}`,
      inputContract: 'CartPole-v1 four-value observation',
      fitnessToRaw: (fitness, maxEpisodeSteps) => fitness * maxEpisodeSteps,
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
    fitnessToRaw: (fitness) => asteroidsFitnessToReturn(fitness),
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
  validationEpisodes: number
  testEpisodes: number
  maxEpisodeSteps: number
}): void {
  if (options.arms.length === 0) throw new Error('At least one arm is required')
  const numericBudgets = {
    populationSize: options.populationSize,
    initialMutations: options.initialMutations,
    generations: options.generations,
    episodes: options.episodes,
    validationEpisodes: options.validationEpisodes,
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
