import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  type BuiltInEvolutionAlgorithmName,
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  EvolutionSession,
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentEvolutionExperiment,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '@neat-evolution/evolution-session'
import { createRNG } from '@neat-evolution/utils'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  CART_POLE_STABILITY_TEST_FITNESS,
  CART_POLE_STABILITY_TRAINING_FITNESS,
  CART_POLE_STRESS_SURVIVAL_FITNESS,
  CART_POLE_V1_MAX_EPISODE_STEPS,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
} from './CartPole.js'
import { createCartPoleAlgorithmOptions } from './cartPoleAlgorithmOptions.js'
import { runCartPoleBaselines } from './cartPoleBaselines.js'
import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from './CartPoleEnvironment.js'

export const CART_POLE_ORACLE_ALGORITHMS = [
  ...SUPPORTED_EVOLUTION_ALGORITHMS,
] as const

export type CartPoleOracleAlgorithm = BuiltInEvolutionAlgorithmName
export interface CartPoleOracleRunOptions {
  algorithm: CartPoleOracleAlgorithm
  seed?: string
  iterations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  testEpisodes?: number
  fitnessProfile?: CartPoleFitnessProfile
  startProfile?: CartPoleStartProfile
  maxEpisodeSteps?: number
  threadCount?: number
  taskCount?: number
  stopOnTarget?: boolean
}

export interface CartPoleOracleCompletedResult extends IndependentExperimentSummary {
  algorithm: CartPoleOracleAlgorithm
  seed: string
  status: 'completed'
  populationSize: number
  initialMutations: number
  trainingEpisodes: number
  testEpisodes: number
  fitnessProfile: CartPoleFitnessProfile
  startProfile: CartPoleStartProfile
  maxEpisodeSteps: number
  maxGenerations: number
  generations: IndependentExperimentGeneration[]
  testFitness: number
  testSurvivalReturn: number
  testV1Return: number
  testRandomBaselineFitness: number
  testSurvivalRandomBaselineReturn: number
  testV1RandomBaselineReturn: number
  testExpertBaselineFitness: number
  testSurvivalExpertBaselineReturn: number
  testV1ExpertBaselineReturn: number
  testSolved: boolean
  reachedTarget: boolean
}

export interface CartPoleOracleFailedResult {
  algorithm: CartPoleOracleAlgorithm
  seed: string
  status: 'failed'
  error: string
}

export type CartPoleOracleResult =
  | CartPoleOracleCompletedResult
  | CartPoleOracleFailedResult

export interface CartPoleOracleMatrixOptions extends Omit<
  CartPoleOracleRunOptions,
  'algorithm'
> {
  algorithms?: readonly CartPoleOracleAlgorithm[]
}

export async function runCartPoleOracleCase(
  options: CartPoleOracleRunOptions
): Promise<CartPoleOracleCompletedResult> {
  const seed = options.seed ?? 'project-05a-cartpole-v1'
  const episodes = options.episodes ?? 100
  const testEpisodes = options.testEpisodes ?? 1_000
  const maxEpisodeSteps =
    options.maxEpisodeSteps ?? CART_POLE_V1_MAX_EPISODE_STEPS
  const maxGenerations = options.iterations ?? 100
  const populationSize = options.populationSize ?? 100
  const initialMutations = options.initialMutations ?? 100
  const fitnessProfile = options.fitnessProfile ?? 'v1'
  const startProfile = options.startProfile ?? 'v1'
  const stopOnTarget = options.stopOnTarget ?? true
  if (!Number.isInteger(testEpisodes) || testEpisodes <= 0) {
    throw new Error('CartPole test episodes must be a positive integer')
  }
  if (!Number.isInteger(maxGenerations) || maxGenerations < 0) {
    throw new Error('CartPole generations must be a non-negative integer')
  }
  const environmentOptions: CartPoleFactoryOptions = {
    episodes,
    maxEpisodeSteps,
    seed,
    fitnessProfile,
    startProfile,
    startSource: 'evaluation',
    normalizeFitness: true,
  }
  const environment = new CartPoleEnvironment(environmentOptions)
  const session = new EvolutionSession({
    algorithm: createCartPoleAlgorithmOptions(options.algorithm),
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/demo/cartpole-environment',
    }),
    population: {
      options: {
        ...defaultPopulationOptions,
        populationSize,
      },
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
    rng: createRNG(`${seed}:evolution:${options.algorithm}`),
  })

  const targetFitness =
    fitnessProfile === 'stability' ? CART_POLE_STABILITY_TRAINING_FITNESS : 1
  const experiment = await runIndependentEvolutionExperiment({
    session,
    maxGenerations,
    targetFitness,
    stopOnTarget,
    label: 'CartPole',
    evaluateChampion: ({ champion, session: activeSession }) => {
      const testEnvironment = new CartPoleEnvironment({
        episodes: testEpisodes,
        maxEpisodeSteps,
        seed: `${seed}:test`,
        fitnessProfile,
        startProfile,
        normalizeFitness: true,
      })
      const championExecutor = activeSession.organismToExecutor(champion)
      const testFitness = testEnvironment.evaluate(championExecutor, {
        rng: createRNG(`${seed}:test-champion`),
      })
      const testSurvivalReturn =
        fitnessProfile === 'v1'
          ? testFitness
          : new CartPoleEnvironment({
              episodes: testEpisodes,
              maxEpisodeSteps,
              seed: `${seed}:test`,
              fitnessProfile: 'v1',
              startProfile,
              normalizeFitness: true,
            }).evaluate(championExecutor, {
              rng: createRNG(`${seed}:test-survival-champion`),
            })
      const testV1Return =
        fitnessProfile === 'v1' && startProfile === 'v1'
          ? testFitness
          : new CartPoleEnvironment({
              episodes: testEpisodes,
              maxEpisodeSteps,
              seed: `${seed}:test`,
              fitnessProfile: 'v1',
              startProfile: 'v1',
              normalizeFitness: true,
            }).evaluate(championExecutor, {
              rng: createRNG(`${seed}:test-v1-champion`),
            })
      const testBaselines = runCartPoleBaselines({
        episodes: testEpisodes,
        maxEpisodeSteps,
        seed: `${seed}:test`,
        fitnessProfile,
        startProfile,
      })
      const testV1Baselines =
        fitnessProfile === 'v1' && startProfile === 'v1'
          ? testBaselines
          : runCartPoleBaselines({
              episodes: testEpisodes,
              maxEpisodeSteps,
              seed: `${seed}:test`,
              fitnessProfile: 'v1',
              startProfile: 'v1',
            })
      const testSurvivalBaselines =
        fitnessProfile === 'v1'
          ? testBaselines
          : runCartPoleBaselines({
              episodes: testEpisodes,
              maxEpisodeSteps,
              seed: `${seed}:test`,
              fitnessProfile: 'v1',
              startProfile,
            })
      const testSolved =
        maxEpisodeSteps === CART_POLE_V1_MAX_EPISODE_STEPS &&
        testV1Return >= 1 &&
        testSurvivalReturn >= CART_POLE_STRESS_SURVIVAL_FITNESS &&
        testFitness >= CART_POLE_STABILITY_TEST_FITNESS

      return {
        testFitness,
        testSurvivalReturn,
        testV1Return,
        testRandomBaselineFitness:
          testBaselines.randomMeanReturn / maxEpisodeSteps,
        testSurvivalRandomBaselineReturn:
          testSurvivalBaselines.randomMeanReturn / maxEpisodeSteps,
        testV1RandomBaselineReturn:
          testV1Baselines.randomMeanReturn / maxEpisodeSteps,
        testExpertBaselineFitness:
          testBaselines.expertMeanReturn / maxEpisodeSteps,
        testSurvivalExpertBaselineReturn:
          testSurvivalBaselines.expertMeanReturn / maxEpisodeSteps,
        testV1ExpertBaselineReturn:
          testV1Baselines.expertMeanReturn / maxEpisodeSteps,
        testSolved,
      }
    },
  })

  return {
    algorithm: options.algorithm,
    seed,
    status: 'completed',
    populationSize,
    initialMutations,
    trainingEpisodes: episodes,
    testEpisodes,
    fitnessProfile,
    startProfile,
    maxEpisodeSteps,
    maxGenerations,
    ...experiment.summary,
    generations: experiment.generations,
    ...experiment.heldOut,
    reachedTarget: experiment.summary.firstTargetGeneration !== null,
  }
}

export async function runCartPoleOracleMatrix(
  options: CartPoleOracleMatrixOptions = {}
): Promise<CartPoleOracleResult[]> {
  const algorithms = options.algorithms ?? CART_POLE_ORACLE_ALGORITHMS
  return runExperimentMatrix<CartPoleOracleAlgorithm, CartPoleOracleResult>({
    algorithms,
    run: (algorithm) => runCartPoleOracleCase({ ...options, algorithm }),
    failure: (algorithm, error): CartPoleOracleFailedResult => ({
      algorithm,
      seed: options.seed ?? 'project-05a-cartpole-v1',
      status: 'failed',
      error,
    }),
  })
}
