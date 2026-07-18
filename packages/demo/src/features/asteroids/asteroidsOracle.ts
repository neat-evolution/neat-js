import type { AlgorithmContext } from '@neat-evolution/core'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  createModuleLearnerConfig,
  EvolutionSession,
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
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
  asteroidsFitnessToReturn,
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

const ASTEROIDS_TARGET_FITNESS = 0.5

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
  const episodes = options.episodes ?? 8
  const testEpisodes = options.testEpisodes ?? 20
  const maxEpisodeSteps = options.maxEpisodeSteps ?? 2_048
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
    number
  >({
    session,
    maxGenerations,
    targetFitness: ASTEROIDS_TARGET_FITNESS,
    ...(options.stopOnTarget == null
      ? {}
      : { stopOnTarget: options.stopOnTarget }),
    label: 'Asteroids',
    evaluateChampion: async ({ champion, session: activeSession }) => {
      learningWork = summarizeLearningWork(
        activeSession.currentPopulation?.evaluator,
        champion.genome
      )
      const inheritedEnvironment = new AsteroidsEnvironment({
        ...environmentOptions,
        episodes: testEpisodes,
        seed: `${seed}:test`,
        scoreAfterLearning: false,
      })
      return inheritedEnvironment.evaluateAsync(
        activeSession.organismToExecutor(champion),
        { rng: createRNG(`${seed}:test-policy`) }
      )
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
    inheritedTestFitness: experiment.heldOut,
    selectionRawReturn: asteroidsFitnessToReturn(
      experiment.summary.selectionFitness
    ),
    inheritedTestRawReturn: asteroidsFitnessToReturn(experiment.heldOut),
    populationSize,
    initialMutations,
    inputEncoding: ASTEROIDS_INPUT_ENCODING,
    trainingEpisodes: episodes,
    testEpisodes,
    maxEpisodeSteps,
    learningWork,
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
