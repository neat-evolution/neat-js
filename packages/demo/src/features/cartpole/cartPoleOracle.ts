import { Activation } from '@neat-evolution/core'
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
  CART_POLE_V1_MAX_EPISODE_STEPS,
  CART_POLE_V1_SOLVED_RETURN,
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
  maxEpisodeSteps?: number
  threadCount?: number
  taskCount?: number
  behaviorCloningLearningRate?: number
  ppoLearningRate?: number
}

export interface CartPoleOracleCompletedResult extends CartPoleOracleCase {
  status: 'completed'
  selectionFitness: number
  inheritedPolicyReturn: number
  randomBaselineReturn: number
  teacherBaselineReturn: number
  solved: boolean
  elapsedMs: number
}

export interface CartPoleOracleUnsupportedResult extends CartPoleOracleCase {
  status: 'unsupported'
  reason: string
}

export interface CartPoleOracleFailedResult extends CartPoleOracleCase {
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
  const support = getCartPoleOracleSupport(options)
  if (!support.supported) {
    return {
      algorithm: options.algorithm,
      mode: options.mode,
      status: 'unsupported',
      reason: support.reason ?? 'Unsupported CartPole oracle case',
    }
  }

  const seed = options.seed ?? 'project-05a-cartpole-v1'
  const episodes = options.episodes ?? 8
  const maxEpisodeSteps =
    options.maxEpisodeSteps ?? CART_POLE_V1_MAX_EPISODE_STEPS
  const outputCount = isPPOMode(options.mode)
    ? CART_POLE_ACTION_COUNT + 1
    : CART_POLE_ACTION_COUNT
  const environmentOptions: CartPoleFactoryOptions = {
    episodes,
    maxEpisodeSteps,
    outputCount,
    seed,
    teacherTargets: isBehaviorCloningMode(options.mode),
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
        populationSize: options.populationSize ?? 100,
      },
    },
    evolution: {
      ...defaultEvolutionOptions,
      iterations: options.iterations ?? 100,
      initialMutations: options.initialMutations ?? 100,
      quiet: true,
    },
    evaluation: {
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

  const startedAt = performance.now()
  try {
    const best = await session.evolve()
    const selectionFitness = best?.fitness ?? 0
    const inheritedPolicyReturn =
      best == null
        ? 0
        : environment.evaluate(session.organismToExecutor(best), {
            rng: createRNG(`${seed}:inherited-policy`),
          })
    const baselines = runCartPoleBaselines({
      episodes,
      maxEpisodeSteps,
      seed,
    })

    return {
      algorithm: options.algorithm,
      mode: options.mode,
      status: 'completed',
      selectionFitness,
      inheritedPolicyReturn,
      randomBaselineReturn: baselines.randomMeanReturn,
      teacherBaselineReturn: baselines.teacherMeanReturn,
      solved:
        maxEpisodeSteps === CART_POLE_V1_MAX_EPISODE_STEPS &&
        inheritedPolicyReturn >= CART_POLE_V1_SOLVED_RETURN,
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
      actionCount: CART_POLE_ACTION_COUNT,
      discountFactor: 0.99,
      clipEpsilon: 0.2,
      entropyCoefficient: 0.01,
      valueLossCoefficient: 0.5,
      gaeLambda: 0.95,
      normalizeAdvantages: true,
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
