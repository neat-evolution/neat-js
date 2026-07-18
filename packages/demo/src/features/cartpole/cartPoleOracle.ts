import type { AnyGenome, EvaluationTelemetryRecord } from '@neat-evolution/core'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  type BuiltInEvolutionAlgorithmName,
  createIndependentWorkerEvaluationConfig,
  createModuleEvaluationTaskConfig,
  createModuleLearnerConfig,
  EvolutionSession,
  type EvolutionSessionOptions,
  type IndependentExperimentGeneration,
  type IndependentExperimentSummary,
  runIndependentEvolutionExperiment,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '@neat-evolution/evolution-session'
import type {
  BehaviorCloningStepAgentConfig,
  PPOStepAgentConfig,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
import { createPolicyAlgorithmOptions } from '../harness/createPolicyAlgorithmOptions.js'
import { runExperimentMatrix } from '../harness/runExperimentMatrix.js'
import {
  CART_POLE_ACTION_COUNT,
  CART_POLE_STABILITY_TEST_FITNESS,
  CART_POLE_STABILITY_TRAINING_FITNESS,
  CART_POLE_STRESS_SURVIVAL_FITNESS,
  CART_POLE_V1_MAX_EPISODE_STEPS,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
} from './CartPole.js'
import {
  CartPoleEnvironment,
  type CartPoleFactoryOptions,
} from './CartPoleEnvironment.js'
import { runCartPoleBaselines } from './cartPoleBaselines.js'

export const CART_POLE_ORACLE_ALGORITHMS = [
  ...SUPPORTED_EVOLUTION_ALGORITHMS,
] as const

export const CART_POLE_ORACLE_MODES = [
  'vanilla',
  'backprop-baldwinian',
  'backprop-lamarckian',
  'ppo-baldwinian',
  'ppo-lamarckian',
] as const

export type CartPoleOracleAlgorithm = BuiltInEvolutionAlgorithmName
export type CartPoleOracleMode = (typeof CART_POLE_ORACLE_MODES)[number]

export interface CartPoleOracleCase {
  algorithm: CartPoleOracleAlgorithm
  mode: CartPoleOracleMode
}

export interface CartPoleOracleSupport {
  supported: boolean
  reason?: string
}

export interface CartPoleOracleRunOptions extends CartPoleOracleCase {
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
  behaviorCloningLearningRate?: number
  ppoLearningRate?: number
  stopOnTarget?: boolean
}

export interface CartPoleOracleGenerationResult
  extends IndependentExperimentGeneration {
  learnerUpdates: number
  learnerSamples: number
}

export interface CartPoleOracleCompletedResult
  extends CartPoleOracleCase,
    IndependentExperimentSummary {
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
  generations: CartPoleOracleGenerationResult[]
  inheritedTestFitness: number
  testFitness: number
  testSurvivalReturn: number
  testV1Return: number
  testRandomBaselineFitness: number
  testSurvivalRandomBaselineReturn: number
  testV1RandomBaselineReturn: number
  testTeacherBaselineFitness: number
  testSurvivalTeacherBaselineReturn: number
  testV1TeacherBaselineReturn: number
  testPolicySolved: boolean
  meetsModeObjective: boolean
}

export interface CartPoleOracleUnsupportedResult extends CartPoleOracleCase {
  seed: string
  status: 'unsupported'
  reason: string
}

export interface CartPoleOracleFailedResult extends CartPoleOracleCase {
  seed: string
  status: 'failed'
  error: string
}

export type CartPoleOracleResult =
  | CartPoleOracleCompletedResult
  | CartPoleOracleUnsupportedResult
  | CartPoleOracleFailedResult

export interface CartPoleOracleMatrixOptions
  extends Omit<CartPoleOracleRunOptions, 'algorithm' | 'mode'> {
  algorithms?: readonly CartPoleOracleAlgorithm[]
  modes?: readonly CartPoleOracleMode[]
}

export function getCartPoleOracleSupport(
  _oracleCase: CartPoleOracleCase
): CartPoleOracleSupport {
  return { supported: true }
}

export function listCartPoleOracleCases(): CartPoleOracleCase[] {
  return CART_POLE_ORACLE_ALGORITHMS.flatMap((algorithm) =>
    CART_POLE_ORACLE_MODES.map((mode) => ({ algorithm, mode }))
  )
}

export async function runCartPoleOracleCase(
  options: CartPoleOracleRunOptions
): Promise<CartPoleOracleCompletedResult | CartPoleOracleUnsupportedResult> {
  const seed = options.seed ?? 'project-05a-cartpole-v1'
  const support = getCartPoleOracleSupport(options)
  if (!support.supported) {
    return {
      algorithm: options.algorithm,
      mode: options.mode,
      seed,
      status: 'unsupported',
      reason: support.reason ?? 'Unsupported CartPole oracle case',
    }
  }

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
  const outputCount = isPPOMode(options.mode)
    ? CART_POLE_ACTION_COUNT + 1
    : CART_POLE_ACTION_COUNT
  const environmentOptions: CartPoleFactoryOptions = {
    episodes,
    maxEpisodeSteps,
    outputCount,
    seed,
    teacherTargets: isBehaviorCloningMode(options.mode),
    fitnessProfile,
    startProfile,
    startSource: 'evaluation',
    normalizeFitness: true,
    scoreAfterLearning: options.mode !== 'vanilla',
  }
  const environment = new CartPoleEnvironment(environmentOptions)
  const session = new EvolutionSession({
    algorithm: createAlgorithmOptions(options.algorithm, options.mode),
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
    ...createLearnerOptions(options),
    // Baldwinian and Lamarckian cases for one algorithm start from the same
    // evolutionary seed. PPO has one additional output and is not structurally
    // identical to the two-output policy modes.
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
    createGeneration: (generation, best, activeSession) => {
      const learner = summarizeLearnerTelemetry(
        activeSession.currentPopulation?.evaluator,
        best.genome
      )
      return {
        ...generation,
        learnerUpdates: learner.updates,
        learnerSamples: learner.samples,
      }
    },
    evaluateChampion: ({ champion, session: activeSession }) => {
      const testEnvironment = new CartPoleEnvironment({
        episodes: testEpisodes,
        maxEpisodeSteps,
        outputCount,
        seed: `${seed}:test`,
        teacherTargets: false,
        fitnessProfile,
        startProfile,
        normalizeFitness: true,
      })
      const championExecutor = activeSession.organismToExecutor(champion)
      const testFitness = testEnvironment.evaluate(championExecutor, {
        rng: createRNG(`${seed}:test-policy`),
      })
      const testSurvivalReturn =
        fitnessProfile === 'v1'
          ? testFitness
          : new CartPoleEnvironment({
              episodes: testEpisodes,
              maxEpisodeSteps,
              outputCount,
              seed: `${seed}:test`,
              teacherTargets: false,
              fitnessProfile: 'v1',
              startProfile,
              normalizeFitness: true,
            }).evaluate(championExecutor, {
              rng: createRNG(`${seed}:test-survival-policy`),
            })
      const testV1Return =
        fitnessProfile === 'v1' && startProfile === 'v1'
          ? testFitness
          : new CartPoleEnvironment({
              episodes: testEpisodes,
              maxEpisodeSteps,
              outputCount,
              seed: `${seed}:test`,
              teacherTargets: false,
              fitnessProfile: 'v1',
              startProfile: 'v1',
              normalizeFitness: true,
            }).evaluate(championExecutor, {
              rng: createRNG(`${seed}:test-v1-policy`),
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
      const testPolicySolved =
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
        testTeacherBaselineFitness:
          testBaselines.teacherMeanReturn / maxEpisodeSteps,
        testSurvivalTeacherBaselineReturn:
          testSurvivalBaselines.teacherMeanReturn / maxEpisodeSteps,
        testV1TeacherBaselineReturn:
          testV1Baselines.teacherMeanReturn / maxEpisodeSteps,
        testPolicySolved,
      }
    },
  })

  return {
    algorithm: options.algorithm,
    mode: options.mode,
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
    inheritedTestFitness: experiment.heldOut.testFitness,
    ...experiment.heldOut,
    meetsModeObjective: experiment.summary.firstTargetGeneration !== null,
  }
}

export async function runCartPoleOracleMatrix(
  options: CartPoleOracleMatrixOptions = {}
): Promise<CartPoleOracleResult[]> {
  const algorithms = options.algorithms ?? CART_POLE_ORACLE_ALGORITHMS
  const modes = options.modes ?? CART_POLE_ORACLE_MODES
  return runExperimentMatrix<
    CartPoleOracleAlgorithm,
    CartPoleOracleMode,
    CartPoleOracleResult
  >({
    algorithms,
    modes,
    run: ({ algorithm, mode }) =>
      runCartPoleOracleCase({ ...options, algorithm, mode }),
    failure: ({ algorithm, mode }, error): CartPoleOracleFailedResult => ({
      algorithm,
      mode,
      seed: options.seed ?? 'project-05a-cartpole-v1',
      status: 'failed',
      error,
    }),
  })
}

function createAlgorithmOptions(
  algorithm: CartPoleOracleAlgorithm,
  mode: CartPoleOracleMode
): EvolutionSessionOptions['algorithm'] {
  return createPolicyAlgorithmOptions({
    algorithm,
    actionCount: CART_POLE_ACTION_COUNT,
    valueHead: isPPOMode(mode),
    trainable: mode !== 'vanilla',
    hiddenLayerSizes: [4, 4],
  })
}

function createLearnerOptions(
  options: CartPoleOracleRunOptions
): Pick<EvolutionSessionOptions, 'learner'> {
  if (options.mode === 'vanilla') return {}

  const inheritance =
    options.mode === 'backprop-lamarckian' || options.mode === 'ppo-lamarckian'
      ? 'lamarckian'
      : 'baldwinian'
  if (isPPOMode(options.mode)) {
    const config: PPOStepAgentConfig = {
      optimizer: {
        kind: 'adam',
        learningRate: options.ppoLearningRate ?? 0.0003,
      },
      policy: {
        kind: 'categorical',
        categories: CART_POLE_ACTION_COUNT,
      },
      discountFactor: 0.99,
      clipRange: 0.2,
      entropyCoefficient: 0.01,
      valueLossCoefficient: 0.5,
      valueClipRange: 0.2,
      targetKL: 0.03,
      gaeLambda: 0.95,
      normalizeAdvantages: true,
      normalization: {
        observations: { clip: 10, epsilon: 1e-8 },
      },
      minibatchSize: 32,
      epochs: 4,
      trajectoryConfig: {
        rolloutLength: 'episode',
        batchTransitions: 128,
      },
    }
    return {
      learner: createModuleLearnerConfig({
        moduleSpecifier: '@neat-evolution/rl-core/ppo',
        inheritance,
        options: { config },
      }),
    }
  }

  const config: BehaviorCloningStepAgentConfig = {
    optimizer: {
      kind: 'sgd',
      learningRate: options.behaviorCloningLearningRate ?? 0.01,
    },
    actionCount: CART_POLE_ACTION_COUNT,
    targetActionKey: 'targetAction',
  }
  return {
    learner: createModuleLearnerConfig({
      moduleSpecifier: '@neat-evolution/rl-core/behavior-cloning',
      inheritance,
      options: { config },
    }),
  }
}

function isPPOMode(mode: CartPoleOracleMode): boolean {
  return mode === 'ppo-baldwinian' || mode === 'ppo-lamarckian'
}

function isBehaviorCloningMode(mode: CartPoleOracleMode): boolean {
  return mode === 'backprop-baldwinian' || mode === 'backprop-lamarckian'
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

function summarizeLearnerTelemetry(
  evaluator: unknown,
  genome: AnyGenome
): { updates: number; samples: number } {
  if (!isEvaluationTelemetryReader(evaluator)) {
    return { updates: 0, samples: 0 }
  }
  let updates = 0
  let samples = 0
  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const learnerUpdates = record.values['learner-updates']
    if (!Array.isArray(learnerUpdates)) continue
    for (const update of learnerUpdates) {
      if (typeof update !== 'object' || update === null) continue
      updates++
      if (
        'samples' in update &&
        typeof update.samples === 'number' &&
        Number.isFinite(update.samples)
      ) {
        samples += update.samples
      }
    }
  }
  return { updates, samples }
}
