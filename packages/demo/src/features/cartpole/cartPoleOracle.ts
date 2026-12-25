import { IndependentEvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'
import { createRNG } from '@neat-evolution/utils'
import { createCartPoleWorker } from '../../workers.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentExperiment,
} from '../harness/runIndependentExperiment.js'
import {
  CART_POLE_STABILITY_TEST_FITNESS,
  CART_POLE_STABILITY_TRAINING_FITNESS,
  CART_POLE_STRESS_SURVIVAL_FITNESS,
  CART_POLE_V1_MAX_EPISODE_STEPS,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
} from './CartPole.js'
import { runCartPoleBaselines } from './cartPoleBaselines.js'
import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from './CartPoleEnvironment.js'
import { createCartPoleGenomeOptions } from './cartPoleGenomeOptions.js'

export interface CartPoleOracleRunOptions {
  algorithm: AlgorithmName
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
  stopOnTarget?: boolean
}

export interface CartPoleOracleCompletedResult extends IndependentExperimentSummary {
  algorithm: AlgorithmName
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
  algorithm: AlgorithmName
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
  algorithms?: readonly AlgorithmName[]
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
  const targetFitness =
    fitnessProfile === 'stability' ? CART_POLE_STABILITY_TRAINING_FITNESS : 1
  const experiment = await runIndependentExperiment({
    session: {
      algorithm: algorithms[options.algorithm],
      environment: new CartPoleEnvironment(environmentOptions),
      createWorker: createCartPoleWorker,
      ...(options.threadCount == null ? {} : { threads: options.threadCount }),
      // Every network of a generation starts from the same states.
      schedule: new IndependentEvaluationSchedule({ seedMode: 'shared' }),
      genomeOptions: createCartPoleGenomeOptions(options.algorithm),
      population: { populationSize },
      initialMutations,
      seed: `${seed}:evolution:${options.algorithm}`,
    },
    maxGenerations,
    targetFitness,
    stopOnTarget,
    evaluateChampion: (championExecutor) => {
      const testEnvironment = new CartPoleEnvironment({
        episodes: testEpisodes,
        maxEpisodeSteps,
        seed: `${seed}:test`,
        fitnessProfile,
        startProfile,
        normalizeFitness: true,
      })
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
  return runExperimentMatrix<AlgorithmName, CartPoleOracleResult>({
    algorithms:
      options.algorithms ?? (Object.keys(algorithms) as AlgorithmName[]),
    run: (algorithm) => runCartPoleOracleCase({ ...options, algorithm }),
    failure: (algorithm, error): CartPoleOracleFailedResult => ({
      algorithm,
      seed: options.seed ?? 'project-05a-cartpole-v1',
      status: 'failed',
      error,
    }),
  })
}
