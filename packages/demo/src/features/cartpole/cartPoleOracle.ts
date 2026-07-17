import {
  Activation,
  type AnyGenome,
  type EvaluationTelemetryRecord,
} from '@neat-evolution/core'
import {
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import {
  defaultBackpropDESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
} from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
  type Organism,
} from '@neat-evolution/evolution'
import {
  type BuiltInEvolutionAlgorithmName,
  EvolutionSession,
  type EvolutionSessionOptions,
  SUPPORTED_EVOLUTION_ALGORITHMS,
} from '@neat-evolution/evolution-session'
import { defaultHyperNEATGenomeOptions } from '@neat-evolution/hyperneat'
import {
  defaultBackpropNEATGenomeOptions,
  defaultNEATGenomeOptions,
} from '@neat-evolution/neat'
import type {
  BehaviorCloningStepAgentConfig,
  PPOStepAgentConfig,
} from '@neat-evolution/rl-core'
import { createRNG } from '@neat-evolution/utils'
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

export interface CartPoleOracleGenerationResult {
  generation: number
  selectionFitness: number
  targetReached: boolean
  learnerUpdates: number
  learnerSamples: number
  elapsedMs: number
}

export interface CartPoleOracleCompletedResult extends CartPoleOracleCase {
  seed: string
  status: 'completed'
  populationSize: number
  initialMutations: number
  trainingEpisodes: number
  testEpisodes: number
  fitnessProfile: CartPoleFitnessProfile
  startProfile: CartPoleStartProfile
  objectiveTarget: number
  maxEpisodeSteps: number
  maxGenerations: number
  evaluatedGenerations: number
  evolvedGenerations: number
  firstSolvedGeneration: number | null
  stopReason: 'target-reached' | 'max-generations'
  generations: CartPoleOracleGenerationResult[]
  selectionFitness: number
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
  timeToSolveMs: number | null
  elapsedMs: number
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
  oracleCase: CartPoleOracleCase
): CartPoleOracleSupport {
  if (
    oracleCase.algorithm === 'CPPN' &&
    (oracleCase.mode === 'ppo-baldwinian' ||
      oracleCase.mode === 'ppo-lamarckian')
  ) {
    return {
      supported: false,
      reason:
        'Direct CPPN outputs are independent scalar generator channels; PPO requires a grouped categorical policy with normalized action probabilities and a separate value head.',
    }
  }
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
    task: {
      kind: 'module',
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/demo/cartpole-environment',
    },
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
    evaluation: {
      schedule: {
        kind: 'independent',
        seedMode: 'shared',
      },
      backend: {
        kind: 'workers',
        ...(options.threadCount == null
          ? {}
          : { threadCount: options.threadCount }),
        ...(options.taskCount == null ? {} : { taskCount: options.taskCount }),
        ...(options.mode === 'vanilla'
          ? {}
          : { executorModuleSpecifier: '@neat-evolution/executor/backprop' }),
      },
    },
    ...createLearnerOptions(options),
    // Baldwinian and Lamarckian cases for one algorithm start from the same
    // evolutionary seed. PPO has one additional output and is not structurally
    // identical to the two-output policy modes.
    rng: createRNG(`${seed}:evolution:${options.algorithm}`),
  })

  const objectiveTarget =
    fitnessProfile === 'stability' ? CART_POLE_STABILITY_TRAINING_FITNESS : 1
  const startedAt = performance.now()
  try {
    const evaluateGeneration = (
      generation: number,
      best: Organism
    ): CartPoleOracleGenerationResult => {
      const selectionFitness = best.fitness ?? 0
      const learner = summarizeLearnerTelemetry(
        session.currentPopulation?.evaluator,
        best.genome
      )
      return {
        generation,
        selectionFitness,
        targetReached: selectionFitness >= objectiveTarget,
        learnerUpdates: learner.updates,
        learnerSamples: learner.samples,
        elapsedMs: performance.now() - startedAt,
      }
    }

    await session.initializePopulation()
    const initialBest = session.currentPopulation?.best()
    if (initialBest == null) {
      throw new Error('CartPole population produced no initial best organism')
    }

    const generations: CartPoleOracleGenerationResult[] = []
    let champion: Organism = initialBest
    let championGeneration = evaluateGeneration(0, initialBest)
    generations.push(championGeneration)
    let firstSolvedGeneration = championGeneration.targetReached ? 0 : null
    let timeToSolveMs = championGeneration.targetReached
      ? championGeneration.elapsedMs
      : null

    for (
      let generation = 1;
      generation <= maxGenerations &&
      (!stopOnTarget || firstSolvedGeneration === null);
      generation++
    ) {
      const generationBest = await session.evolve({ iterations: 1 })
      if (generationBest == null) {
        throw new Error(
          `CartPole population produced no best organism in generation ${generation}`
        )
      }
      const generationResult = evaluateGeneration(generation, generationBest)
      generations.push(generationResult)
      if (
        generationResult.selectionFitness > championGeneration.selectionFitness
      ) {
        champion = generationBest
        championGeneration = generationResult
      }
      if (generationResult.targetReached && firstSolvedGeneration === null) {
        firstSolvedGeneration = generation
        timeToSolveMs = generationResult.elapsedMs
        if (stopOnTarget) {
          champion = generationBest
          championGeneration = generationResult
        }
      }
    }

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
    const championExecutor = session.organismToExecutor(champion)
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
    const normalizedTestRandomFitness =
      testBaselines.randomMeanReturn / maxEpisodeSteps
    const normalizedTestTeacherFitness =
      testBaselines.teacherMeanReturn / maxEpisodeSteps
    const testPolicySolved =
      maxEpisodeSteps === CART_POLE_V1_MAX_EPISODE_STEPS &&
      testV1Return >= 1 &&
      testSurvivalReturn >= CART_POLE_STRESS_SURVIVAL_FITNESS &&
      testFitness >= CART_POLE_STABILITY_TEST_FITNESS
    const meetsModeObjective = firstSolvedGeneration !== null
    const evolvedGenerations = generations.length - 1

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
      objectiveTarget,
      maxEpisodeSteps,
      maxGenerations,
      evaluatedGenerations: generations.length,
      evolvedGenerations,
      firstSolvedGeneration,
      stopReason:
        stopOnTarget && firstSolvedGeneration !== null
          ? 'target-reached'
          : 'max-generations',
      generations,
      selectionFitness: championGeneration.selectionFitness,
      testFitness,
      testSurvivalReturn,
      testV1Return,
      testRandomBaselineFitness: normalizedTestRandomFitness,
      testSurvivalRandomBaselineReturn:
        testSurvivalBaselines.randomMeanReturn / maxEpisodeSteps,
      testV1RandomBaselineReturn:
        testV1Baselines.randomMeanReturn / maxEpisodeSteps,
      testTeacherBaselineFitness: normalizedTestTeacherFitness,
      testSurvivalTeacherBaselineReturn:
        testSurvivalBaselines.teacherMeanReturn / maxEpisodeSteps,
      testV1TeacherBaselineReturn:
        testV1Baselines.teacherMeanReturn / maxEpisodeSteps,
      testPolicySolved,
      meetsModeObjective,
      timeToSolveMs,
      elapsedMs: performance.now() - startedAt,
    }
  } finally {
    await session.terminate()
  }
}

export async function runCartPoleOracleMatrix(
  options: CartPoleOracleMatrixOptions = {}
): Promise<CartPoleOracleResult[]> {
  const algorithms = options.algorithms ?? CART_POLE_ORACLE_ALGORITHMS
  const modes = options.modes ?? CART_POLE_ORACLE_MODES
  const results: CartPoleOracleResult[] = []

  for (const algorithm of algorithms) {
    for (const mode of modes) {
      try {
        results.push(
          await runCartPoleOracleCase({ ...options, algorithm, mode })
        )
      } catch (error) {
        results.push({
          algorithm,
          mode,
          seed: options.seed ?? 'project-05a-cartpole-v1',
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }
  return results
}

function createAlgorithmOptions(
  algorithm: CartPoleOracleAlgorithm,
  mode: CartPoleOracleMode
): EvolutionSessionOptions['algorithm'] {
  const outputActivation = isPPOMode(mode)
    ? ([
        [2, Activation.Softmax],
        [1, Activation.Linear],
      ] as const)
    : ([[2, Activation.Softmax]] as const)
  const backprop = mode !== 'vanilla'

  switch (algorithm) {
    case 'NEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...(backprop
            ? defaultBackpropNEATGenomeOptions
            : defaultNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case 'CPPN':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultCPPNGenomeOptions,
          hiddenActivations: [...defaultCPPNNodeOptions.hiddenActivations],
          outputActivations: [Activation.Sigmoid],
        },
      }
    case 'HyperNEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          hiddenLayerSizes: [4, 4],
          outputActivation,
        },
      }
    case 'ES-HyperNEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultESHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case 'DES-HyperNEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...(backprop
            ? defaultBackpropDESHyperNEATGenomeOptions
            : defaultDESHyperNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
  }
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
      learner: {
        kind: 'module',
        moduleSpecifier: '@neat-evolution/rl-core/ppo',
        inheritance,
        options: { config },
      },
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
    learner: {
      kind: 'module',
      moduleSpecifier: '@neat-evolution/rl-core/behavior-cloning',
      inheritance,
      options: { config },
    },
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
