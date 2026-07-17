import { Activation } from '@neat-evolution/core'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  EvolutionSession,
  type LearnerConfig,
  type WorkerEvaluationBackendConfig,
} from '@neat-evolution/evolution-session'
import {
  defaultNEATGenomeOptions,
  type NEATGenome,
  type NEATGenomeOptions,
} from '@neat-evolution/neat'
import type { PPOStepAgentConfig } from '@neat-evolution/rl-core'
import type {
  A2CStepAgentConfig,
  ActorCriticStepAgentConfig,
  DeepQLearningStepAgentConfig,
  QLearningStepAgentConfig,
} from '@neat-evolution/rl-core/experimental'
import { createRNG } from '@neat-evolution/utils'
import { StepControlEnvironment } from '../step-control/StepControlEnvironment.js'
import { StepBanditEnvironment } from './StepBanditEnvironment.js'

type StepAlgorithm =
  | 'actor-critic'
  | 'n-step-actor-critic'
  | 'q-learning'
  | 'dqn'
  | 'a2c'
  | 'ppo'

type StepEnvironmentKind = 'bandit' | 'control'

function parseArgs(argv: string[]) {
  const args = {
    algorithm: 'actor-critic' as StepAlgorithm,
    environment: 'bandit' as StepEnvironmentKind,
    learningRate: 0.1,
    iterations: 100,
    seconds: 0,
    seed: 'phase11-step-demo' as string | undefined,
    entropyCoefficient: 0.01,
    threadCount: undefined as number | undefined,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--lr' && next) {
      args.learningRate = Number(next)
      i++
    } else if (arg === '--iterations' && next) {
      args.iterations = Number(next)
      i++
    } else if (arg === '--seconds' && next) {
      args.seconds = Number(next)
      i++
    } else if (arg === '--seed' && next) {
      args.seed = next
      i++
    } else if (arg === '--no-seed') {
      args.seed = undefined
    } else if (arg === '--entropy' && next) {
      args.entropyCoefficient = Number(next)
      i++
    } else if (arg === '--threads' && next) {
      args.threadCount = Number(next)
      i++
    } else if (arg === '--algorithm' && next) {
      if (
        next === 'actor-critic' ||
        next === 'n-step-actor-critic' ||
        next === 'q-learning' ||
        next === 'dqn' ||
        next === 'a2c' ||
        next === 'ppo'
      ) {
        args.algorithm = next
      } else {
        throw new Error(`Unknown step demo algorithm: ${next}`)
      }
      i++
    } else if (arg === '--environment' && next) {
      if (next === 'bandit' || next === 'control') {
        args.environment = next
      } else {
        throw new Error(`Unknown step demo environment: ${next}`)
      }
      i++
    }
  }

  return args
}

interface RunResult {
  fitnessLog: number[]
  bestFitness: number
  bestGenome: NEATGenome | undefined
}

const args = parseArgs(process.argv.slice(2))

const rootRng = args.seed != null ? createRNG(args.seed) : createRNG()

const actionCount = args.environment === 'control' ? 2 : 3
const discountFactor = args.environment === 'control' ? 0.9 : 0

const acConfig: ActorCriticStepAgentConfig = {
  learningRate: args.learningRate,
  actionCount,
  variant: args.algorithm === 'n-step-actor-critic' ? 'n-step' : 'one-step',
  ...(args.algorithm === 'n-step-actor-critic' ? { nStepHorizon: 3 } : {}),
  gradientConfig: {
    discountFactor,
    entropyCoefficient: args.entropyCoefficient,
    clipGradients: false,
    gradientClipValue: 1,
  },
  rolloutConfig: {
    rolloutLength: 'episode',
  },
}

const qlConfig: QLearningStepAgentConfig = {
  learningRate: args.learningRate,
  actionCount,
  discountFactor,
  epsilonInitial: 0.2,
  epsilonDecayPerEpisode: 1,
  epsilonMinimum: 0.2,
  rolloutConfig: {
    rolloutLength: 'episode',
  },
}

const dqnConfig: DeepQLearningStepAgentConfig = {
  learningRate: args.learningRate,
  actionCount,
  discountFactor,
  epsilonInitial: 0.2,
  epsilonDecayPerEpisode: 0.98,
  epsilonMinimum: 0.05,
  replayCapacity: 128,
  replayBatchSize: 8,
  replayWarmupSize: 8,
  trainEverySteps: 1,
  gradientStepsPerUpdate: 1,
  targetSyncInterval: 4,
}

const a2cConfig: A2CStepAgentConfig = {
  learningRate: args.learningRate,
  actionCount,
  discountFactor,
  gaeLambda: 0.95,
  normalizeAdvantages: true,
  gradientConfig: {
    entropyCoefficient: args.entropyCoefficient,
    clipGradients: false,
    gradientClipValue: 1,
  },
  trajectoryConfig: {
    rolloutLength: 'episode',
    batchTransitions: args.environment === 'control' ? 12 : 30,
  },
}

const ppoConfig: PPOStepAgentConfig = {
  optimizer: { kind: 'sgd', learningRate: args.learningRate },
  policy: { kind: 'categorical', categories: actionCount },
  discountFactor,
  clipRange: 0.2,
  entropyCoefficient: args.entropyCoefficient,
  gaeLambda: 0.95,
  normalizeAdvantages: true,
  minibatchSize: args.environment === 'control' ? 4 : 6,
  epochs: 3,
  trajectoryConfig: {
    rolloutLength: 'episode',
    batchTransitions: args.environment === 'control' ? 12 : 30,
  },
}

const stepPluginPathname: string = {
  'actor-critic': '@neat-evolution/rl-core/experimental/actor-critic',
  'n-step-actor-critic': '@neat-evolution/rl-core/experimental/actor-critic',
  'q-learning': '@neat-evolution/rl-core/experimental/q-learning',
  dqn: '@neat-evolution/rl-core/experimental/dqn',
  a2c: '@neat-evolution/rl-core/experimental/a2c',
  ppo: '@neat-evolution/rl-core/ppo',
}[args.algorithm]

const stepConfig:
  | ActorCriticStepAgentConfig
  | QLearningStepAgentConfig
  | DeepQLearningStepAgentConfig
  | A2CStepAgentConfig
  | PPOStepAgentConfig = {
  'actor-critic': acConfig,
  'n-step-actor-critic': acConfig,
  'q-learning': qlConfig,
  dqn: dqnConfig,
  a2c: a2cConfig,
  ppo: ppoConfig,
}[args.algorithm]

const outputCount =
  args.algorithm === 'q-learning' || args.algorithm === 'dqn'
    ? actionCount
    : actionCount + 1

const backend: WorkerEvaluationBackendConfig = {
  kind: 'workers',
  ...(args.threadCount != null ? { threadCount: args.threadCount } : {}),
  executorModuleSpecifier: '@neat-evolution/executor/backprop',
}

const learner: LearnerConfig = {
  kind: 'module',
  moduleSpecifier: stepPluginPathname,
  inheritance: 'lamarckian',
  options: { config: stepConfig },
}

const outputActivation: NEATGenomeOptions['outputActivation'] =
  args.algorithm === 'q-learning' || args.algorithm === 'dqn'
    ? Activation.Linear
    : [
        [actionCount, Activation.Softmax],
        [1, Activation.Linear],
      ]

const environment =
  args.environment === 'control'
    ? new StepControlEnvironment(outputCount)
    : new StepBanditEnvironment(outputCount)
const environmentPathname =
  args.environment === 'control'
    ? '@neat-evolution/demo/step-control-environment'
    : '@neat-evolution/demo/step-bandit-environment'

async function run(): Promise<RunResult> {
  const fitnessLog: number[] = []

  const session = new EvolutionSession({
    algorithm: {
      name: 'NEAT',
      genomeOptions: {
        ...defaultNEATGenomeOptions,
        outputActivation,
      },
    },
    task: {
      kind: 'module',
      descriptor: environment,
      moduleSpecifier: environmentPathname,
    },
    population: {
      options: {
        ...defaultPopulationOptions,
      },
    },
    evolution: {
      ...defaultEvolutionOptions,
      iterations: args.iterations,
      secondsLimit: args.seconds,
      quiet: true,
      afterEvaluate: (population) => {
        fitnessLog.push(population.best()?.fitness ?? 0)
      },
    },
    evaluation: {
      backend,
    },
    learner,
    rng: rootRng,
  })

  try {
    const best = await session.evolve()
    return {
      fitnessLog,
      bestFitness: best?.fitness ?? 0,
      bestGenome: best?.genome as NEATGenome | undefined,
    }
  } finally {
    await session.terminate()
  }
}

const result = await run()

console.log(`Step ${args.algorithm} demo complete`)
console.log(`  Environment: ${args.environment}`)
console.log(`  Best fitness: ${result.bestFitness.toFixed(6)}`)
console.log(`  Evaluations: ${result.fitnessLog.length}`)
if (result.bestGenome != null) {
  console.log(`  Best genome outputs: ${result.bestGenome.outputs.size}`)
}
