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
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  type AsteroidsFactoryOptions,
  asteroidsFitnessToReturn,
  createAsteroidsScreenInputPoints,
} from './AsteroidsEnvironment.js'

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
  observation?: 'ram' | 'screen'
  threadCount?: number
  taskCount?: number
  learningRate?: number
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
  observation: 'ram' | 'screen'
  trainingEpisodes: number
  testEpisodes: number
  maxEpisodeSteps: number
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

export async function runAsteroidsOracleCase(
  options: AsteroidsOracleRunOptions
): Promise<AsteroidsOracleCompletedResult> {
  const populationSize = options.populationSize ?? 32
  const initialMutations = options.initialMutations ?? 100
  const maxGenerations = options.iterations ?? 500
  const episodes = options.episodes ?? 4
  const testEpisodes = options.testEpisodes ?? 20
  const maxEpisodeSteps = options.maxEpisodeSteps ?? 2_048
  const observation = options.observation ?? 'ram'
  const seed = options.seed ?? 'demo:asteroids'
  const ppo = options.mode !== 'vanilla'
  const outputCount = ASTEROIDS_ACTION_COUNT + (ppo ? 1 : 0)
  const environmentOptions: AsteroidsFactoryOptions = {
    outputCount,
    episodes,
    maxEpisodeSteps,
    frameSkip: options.frameSkip ?? 4,
    maxNoops: options.maxNoops ?? 30,
    observation,
    seed,
    normalizeFitness: true,
    scoreAfterLearning: ppo,
  }
  const environment = new AsteroidsEnvironment(environmentOptions)
  const session = new EvolutionSession({
    algorithm: createPolicyAlgorithmOptions({
      algorithm: options.algorithm,
      actionCount: ASTEROIDS_ACTION_COUNT,
      valueHead: ppo,
      trainable: ppo,
      hiddenLayerSizes: observation === 'ram' ? [16, 16] : [32, 16],
      ...(observation === 'screen'
        ? { inputPoints: createAsteroidsScreenInputPoints() }
        : {}),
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
      ? { learner: createPPOLearner(options, episodes, maxEpisodeSteps) }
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
    observation,
    trainingEpisodes: episodes,
    testEpisodes,
    maxEpisodeSteps,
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

function createPPOLearner(
  options: AsteroidsOracleRunOptions,
  episodes: number,
  maxEpisodeSteps: number
) {
  const availableTransitions = episodes * maxEpisodeSteps
  const batchTransitions = Math.min(2_048, availableTransitions)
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
    minibatchSize: Math.min(256, batchTransitions),
    epochs: 4,
    trajectoryConfig: {
      rolloutLength: Math.min(256, maxEpisodeSteps),
      batchTransitions,
    },
  }
  return createModuleLearnerConfig({
    moduleSpecifier: '@neat-evolution/rl-core/ppo',
    inheritance:
      options.mode === 'ppo-lamarckian' ? 'lamarckian' : 'baldwinian',
    options: { config },
  })
}
