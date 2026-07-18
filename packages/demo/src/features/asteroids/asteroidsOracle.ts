import type {
  AlgorithmContext,
  AnyGenome,
  EvaluationTelemetryRecord,
} from '@neat-evolution/core'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  createModuleLearnerConfig,
  EvolutionSession,
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentEvolutionExperiment,
} from '@neat-evolution/evolution-session'
import type { PPOStepAgentConfig } from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { createPolicyAlgorithmOptions } from '../harness/createPolicyAlgorithmOptions.js'
import type { DemoAlgorithm, DemoMode } from '../harness/demoMatrix.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  type LearningWorkSummary,
  summarizeLearningWork,
} from '../harness/summarizeLearningWork.js'
import {
  ASTEROIDS_ACHIEVEMENT_SCORE,
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_STANDARD_MAX_DECISION_STEPS,
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
  asteroidsFitnessToReturn,
  asteroidsReturnToFitness,
} from './AsteroidsEnvironment.js'
import {
  ASTEROIDS_INPUT_ENCODING,
  createAsteroidsSceneInputPoints,
} from './AsteroidsRamScene.js'

export type AsteroidsMode = Extract<
  DemoMode,
  'vanilla' | 'ppo-baldwinian' | 'ppo-lamarckian'
>

export interface AsteroidsOracleRunOptions {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  frameSkip?: number
  maxNoops?: number
  threadCount?: number
  taskCount?: number
  learningRate?: number
  ppoEpochs?: number
  batchTransitions?: number
  minibatchSize?: number
  rolloutLength?: number
  stopOnTarget?: boolean
}

export interface AsteroidsOracleCompletedResult
  extends IndependentExperimentSummary {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  status: 'completed'
  inheritedTestFitness: number
  selectionRawReturn: number
  inheritedTestRawReturn: number
  populationSize: number
  initialMutations: number
  inputEncoding: typeof ASTEROIDS_INPUT_ENCODING
  trainingEpisodes: number
  testEpisodes: number
  maxEpisodeSteps: number
  ppoLearningBudget?: AsteroidsPPOLearningBudget
  learningWork: LearningWorkSummary
  generations: AsteroidsOracleGenerationResult[]
  achievementConfirmed: boolean
}

export interface AsteroidsOracleGenerationResult
  extends IndependentExperimentGeneration {
  rawReturn: number
  populationMeanFitness: number
  populationMedianFitness: number
}

export interface AsteroidsOracleFailedResult {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  status: 'failed'
  error: string
}

export type AsteroidsOracleResult =
  | AsteroidsOracleCompletedResult
  | AsteroidsOracleFailedResult

const ASTEROIDS_TARGET_FITNESS = asteroidsReturnToFitness(
  ASTEROIDS_ACHIEVEMENT_SCORE
)

export interface AsteroidsPPOLearningBudget {
  epochsPerBatch: number
  batchTransitions: number
  minibatchSize: number
  rolloutLength: number
  maximumTransitionsPerLifetime: number
  maximumBatchesPerLifetime: number
}

export async function runAsteroidsOracleCase(
  options: AsteroidsOracleRunOptions
): Promise<AsteroidsOracleCompletedResult> {
  const populationSize = options.populationSize ?? 32
  const initialMutations = options.initialMutations ?? 100
  const maxGenerations = options.iterations ?? 500
  const episodes = options.episodes ?? 16
  const testEpisodes = options.testEpisodes ?? 100
  const maxEpisodeSteps =
    options.maxEpisodeSteps ?? ASTEROIDS_STANDARD_MAX_DECISION_STEPS
  const seed = options.seed ?? 'demo:asteroids'
  const ppo = options.mode !== 'vanilla'
  const outputCount = ASTEROIDS_ACTION_COUNT + (ppo ? 1 : 0)
  const environmentOptions: AsteroidsFactoryOptions = {
    outputCount,
    episodes,
    maxEpisodeSteps,
    frameSkip: options.frameSkip ?? 4,
    maxNoops: options.maxNoops ?? 30,
    seed,
    normalizeFitness: true,
    scoreAfterLearning: ppo,
  }
  const environment = new AsteroidsEnvironment(environmentOptions)
  let learningWork: LearningWorkSummary | undefined
  const session = new EvolutionSession({
    algorithm: createPolicyAlgorithmOptions({
      algorithm: options.algorithm,
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: ppo,
      trainable: ppo,
      hiddenLayerSizes: [16, 16],
      inputPoints: createAsteroidsSceneInputPoints(),
    }),
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/demo/asteroids-environment',
    }),
    population: {
      options: { ...defaultPopulationOptions, populationSize },
    },
    evolution: {
      ...defaultEvolutionOptions,
      iterations: maxGenerations,
      initialMutations,
      quiet: true,
    },
    evaluation: createIndependentWorkerEvaluationConfig({
      seedMode: 'shared',
      ...(options.threadCount == null
        ? {}
        : { threadCount: options.threadCount }),
      ...(options.taskCount == null ? {} : { taskCount: options.taskCount }),
    }),
    ...(ppo
      ? {
          learner: createPPOLearner(
            resolvePPOLearningBudget(options, episodes, maxEpisodeSteps),
            options
          ),
        }
      : {}),
    rng: createRNG(`${seed}:evolution:${options.algorithm}`),
  })

  const experiment = await runIndependentEvolutionExperiment<
    AlgorithmContext,
    { fitness: number; rawReturn: number },
    AsteroidsOracleGenerationResult
  >({
    session,
    maxGenerations,
    targetFitness: ASTEROIDS_TARGET_FITNESS,
    ...(options.stopOnTarget == null
      ? {}
      : { stopOnTarget: options.stopOnTarget }),
    label: 'Asteroids',
    createGeneration: (generation, best, activeSession) => {
      const fitnesses = Array.from(
        activeSession.currentPopulation?.organismValues() ?? []
      ).map((organism) => organism.fitness ?? 0)
      fitnesses.sort((left, right) => left - right)
      return {
        ...generation,
        // A primed population can be capable, but it has not learned through
        // evolution yet. Never report generation zero as an achievement.
        targetReached:
          generation.generation > 0 &&
          generation.selectionFitness >= ASTEROIDS_TARGET_FITNESS,
        rawReturn: readRawReturn(
          activeSession.currentPopulation?.evaluator,
          best.genome,
          generation.selectionFitness
        ),
        populationMeanFitness: mean(fitnesses),
        populationMedianFitness: median(fitnesses),
      }
    },
    evaluateChampion: async ({ champion, session: activeSession }) => {
      learningWork = summarizeLearningWork(
        activeSession.currentPopulation?.evaluator,
        champion.genome
      )
      const inheritedEnvironment = new AsteroidsEnvironment({
        ...environmentOptions,
        episodes: testEpisodes,
        seed: `${seed}:test`,
        normalizeFitness: false,
        scoreAfterLearning: false,
      })
      const rawReturn = await inheritedEnvironment.evaluateAsync(
        activeSession.organismToExecutor(champion),
        { rng: createRNG(`${seed}:test-policy`) }
      )
      return {
        rawReturn,
        fitness: asteroidsReturnToFitness(rawReturn),
      }
    },
  })
  if (learningWork == null) {
    throw new Error('Asteroids experiment did not summarize champion work')
  }

  return {
    algorithm: options.algorithm,
    mode: options.mode,
    status: 'completed',
    ...experiment.summary,
    inheritedTestFitness: experiment.heldOut.fitness,
    selectionRawReturn: experiment.championGeneration.rawReturn,
    inheritedTestRawReturn: experiment.heldOut.rawReturn,
    populationSize,
    initialMutations,
    inputEncoding: ASTEROIDS_INPUT_ENCODING,
    trainingEpisodes: episodes,
    testEpisodes,
    maxEpisodeSteps,
    learningWork,
    generations: experiment.generations,
    achievementConfirmed:
      experiment.summary.firstTargetGeneration != null &&
      experiment.heldOut.rawReturn >= ASTEROIDS_ACHIEVEMENT_SCORE,
    ...(ppo
      ? {
          ppoLearningBudget: resolvePPOLearningBudget(
            options,
            episodes,
            maxEpisodeSteps
          ),
        }
      : {}),
  }
}

interface EvaluationTelemetryReader {
  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined
}

function isEvaluationTelemetryReader(
  value: unknown
): value is EvaluationTelemetryReader {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getTelemetry' in value &&
    typeof value.getTelemetry === 'function'
  )
}

function readRawReturn(
  evaluator: unknown,
  genome: AnyGenome,
  fallbackFitness: number
): number {
  if (isEvaluationTelemetryReader(evaluator)) {
    for (const record of evaluator.getTelemetry(genome) ?? []) {
      const rawReturn = record.values['asteroids.meanRawReturn']
      if (typeof rawReturn === 'number' && Number.isFinite(rawReturn)) {
        return rawReturn
      }
    }
  }
  return asteroidsFitnessToReturn(fallbackFitness)
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const middle = Math.floor(values.length / 2)
  const right = values[middle]
  if (right == null) return 0
  if (values.length % 2 !== 0) return right
  const left = values[middle - 1]
  return left == null ? right : (left + right) / 2
}

export async function runAsteroidsOracleMatrix(
  options: Omit<AsteroidsOracleRunOptions, 'algorithm' | 'mode'> & {
    algorithms: readonly DemoAlgorithm[]
    modes: readonly AsteroidsMode[]
  }
): Promise<AsteroidsOracleResult[]> {
  return runExperimentMatrix<
    DemoAlgorithm,
    AsteroidsMode,
    AsteroidsOracleResult
  >({
    algorithms: options.algorithms,
    modes: options.modes,
    run: ({ algorithm, mode }) =>
      runAsteroidsOracleCase({ ...options, algorithm, mode }),
    failure: ({ algorithm, mode }, error): AsteroidsOracleFailedResult => ({
      algorithm,
      mode,
      status: 'failed',
      error,
    }),
  })
}

function resolvePPOLearningBudget(
  options: AsteroidsOracleRunOptions,
  episodes: number,
  maxEpisodeSteps: number
): AsteroidsPPOLearningBudget {
  const maximumTransitionsPerLifetime = episodes * maxEpisodeSteps
  const batchTransitions =
    options.batchTransitions ?? Math.min(2_048, maximumTransitionsPerLifetime)
  const minibatchSize = options.minibatchSize ?? Math.min(256, batchTransitions)
  const rolloutLength = options.rolloutLength ?? Math.min(256, maxEpisodeSteps)
  return {
    epochsPerBatch: options.ppoEpochs ?? 4,
    batchTransitions,
    minibatchSize,
    rolloutLength,
    maximumTransitionsPerLifetime,
    maximumBatchesPerLifetime: Math.ceil(
      maximumTransitionsPerLifetime / batchTransitions
    ),
  }
}

function createPPOLearner(
  budget: AsteroidsPPOLearningBudget,
  options: AsteroidsOracleRunOptions
) {
  const config: PPOStepAgentConfig = {
    optimizer: {
      kind: 'adam',
      learningRate: options.learningRate ?? 0.00025,
    },
    policy: { kind: 'categorical', categories: ASTEROIDS_ACTION_COUNT },
    discountFactor: 0.99,
    gaeLambda: 0.95,
    clipRange: 0.1,
    entropyCoefficient: 0.01,
    valueLossCoefficient: 0.5,
    valueClipRange: 0.1,
    targetKL: 0.02,
    normalizeAdvantages: true,
    minibatchSize: budget.minibatchSize,
    epochs: budget.epochsPerBatch,
    trajectoryConfig: {
      rolloutLength: budget.rolloutLength,
      batchTransitions: budget.batchTransitions,
    },
  }
  return createModuleLearnerConfig({
    moduleSpecifier: '@neat-evolution/rl-core/ppo',
    inheritance:
      options.mode === 'ppo-lamarckian' ? 'lamarckian' : 'baldwinian',
    options: { config },
  })
}
