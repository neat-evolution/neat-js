import type { BuiltInEvolutionAlgorithmName } from '@neat-evolution/evolution-session'
import {
  CART_POLE_FITNESS_PROFILES,
  CART_POLE_START_PROFILES,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
} from './CartPole.js'
import {
  CART_POLE_ORACLE_ALGORITHMS,
  CART_POLE_ORACLE_MODES,
  type CartPoleOracleAlgorithm,
  type CartPoleOracleMode,
  type CartPoleOracleResult,
  runCartPoleOracleMatrix,
} from './cartPoleOracle.js'

type Preset = 'smoke' | 'audit' | 'benchmark'

const INDIRECT_CART_POLE_ALGORITHMS = [
  'HyperNEAT',
  'ES-HyperNEAT',
  'DES-HyperNEAT',
] as const satisfies readonly CartPoleOracleAlgorithm[]

interface Args {
  preset: Preset
  algorithms: CartPoleOracleAlgorithm[]
  modes: CartPoleOracleMode[]
  seed: string
  strict: boolean
  generations?: number
  populationSize?: number
  initialMutations?: number
  episodes?: number
  testEpisodes?: number
  maxEpisodeSteps?: number
  threadCount?: number
  taskCount?: number
  fitnessProfile?: CartPoleFitnessProfile
  startProfile?: CartPoleStartProfile
  fixedWork: boolean
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    preset: 'smoke',
    algorithms: [...CART_POLE_ORACLE_ALGORITHMS],
    modes: [...CART_POLE_ORACLE_MODES],
    seed: 'project-05a-cartpole-v1',
    strict: false,
    fixedWork: false,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--preset' && next) {
      if (next !== 'smoke' && next !== 'audit' && next !== 'benchmark') {
        throw new Error(`Unknown CartPole preset: ${next}`)
      }
      args.preset = next
      i++
    } else if (arg === '--algorithm' && next) {
      args.algorithms =
        next === 'all'
          ? [...CART_POLE_ORACLE_ALGORITHMS]
          : next === 'indirect'
            ? [...INDIRECT_CART_POLE_ALGORITHMS]
            : [parseAlgorithm(next)]
      i++
    } else if (arg === '--mode' && next) {
      args.modes =
        next === 'all' ? [...CART_POLE_ORACLE_MODES] : [parseMode(next)]
      i++
    } else if (arg === '--seed' && next) {
      args.seed = next
      i++
    } else if (arg === '--generations' && next) {
      args.generations = parseNonNegativeInteger(next, 'generations')
      i++
    } else if (arg === '--population' && next) {
      args.populationSize = parsePositiveInteger(next, 'population')
      i++
    } else if (arg === '--initial-mutations' && next) {
      args.initialMutations = parseNonNegativeInteger(next, 'initial mutations')
      i++
    } else if (arg === '--episodes' && next) {
      args.episodes = parsePositiveInteger(next, 'episodes')
      i++
    } else if (arg === '--test-episodes' && next) {
      args.testEpisodes = parsePositiveInteger(next, 'test episodes')
      i++
    } else if (arg === '--steps' && next) {
      args.maxEpisodeSteps = parsePositiveInteger(next, 'steps')
      i++
    } else if (arg === '--threads' && next) {
      args.threadCount = parsePositiveInteger(next, 'threads')
      i++
    } else if (arg === '--tasks' && next) {
      args.taskCount = parsePositiveInteger(next, 'tasks')
      i++
    } else if (arg === '--fitness' && next) {
      args.fitnessProfile = parseFitnessProfile(next)
      i++
    } else if (arg === '--starts' && next) {
      args.startProfile = parseStartProfile(next)
      i++
    } else if (arg === '--fixed-work') {
      args.fixedWork = true
    } else if (arg === '--strict') {
      args.strict = true
    }
  }
  return args
}

function parseFitnessProfile(value: string): CartPoleFitnessProfile {
  if (CART_POLE_FITNESS_PROFILES.includes(value as CartPoleFitnessProfile)) {
    return value as CartPoleFitnessProfile
  }
  throw new Error(`Unknown CartPole fitness profile: ${value}`)
}

function parseStartProfile(value: string): CartPoleStartProfile {
  if (CART_POLE_START_PROFILES.includes(value as CartPoleStartProfile)) {
    return value as CartPoleStartProfile
  }
  throw new Error(`Unknown CartPole start profile: ${value}`)
}

function parseAlgorithm(value: string): BuiltInEvolutionAlgorithmName {
  if (
    CART_POLE_ORACLE_ALGORITHMS.includes(value as BuiltInEvolutionAlgorithmName)
  ) {
    return value as BuiltInEvolutionAlgorithmName
  }
  throw new Error(`Unknown CartPole algorithm: ${value}`)
}

function parseMode(value: string): CartPoleOracleMode {
  if (CART_POLE_ORACLE_MODES.includes(value as CartPoleOracleMode)) {
    return value as CartPoleOracleMode
  }
  throw new Error(`Unknown CartPole mode: ${value}`)
}

function parsePositiveInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`CartPole ${label} must be a positive integer`)
  }
  return parsed
}

function parseNonNegativeInteger(value: string, label: string): number {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`CartPole ${label} must be a non-negative integer`)
  }
  return parsed
}

function printResult(result: CartPoleOracleResult): void {
  const label = `${result.algorithm}/${result.mode}`
  if (result.status === 'unsupported') {
    console.log(`${label} unsupported: ${result.reason}`)
  } else if (result.status === 'failed') {
    console.log(`${label} failed: ${result.error}`)
  } else {
    console.log(`\n${label}`)
    console.log(
      `  fitness=${result.fitnessProfile} starts=${result.startProfile} target=${result.objectiveTarget.toFixed(3)} population=${result.populationSize} priming-passes=${result.initialMutations}`
    )
    console.log(
      result.mode === 'vanilla'
        ? `  selection=${result.trainingEpisodes} fresh shared starts/generation; test=${result.testEpisodes} fixed unseen starts`
        : `  adaptation=${result.trainingEpisodes} fresh shared starts + redeveloped frozen score=${result.trainingEpisodes} separate shared starts/generation; test=${result.testEpisodes} fixed unseen starts`
    )
    let bestObjective = -Infinity
    for (let i = 0; i < result.generations.length; i++) {
      const generation = result.generations[i]
      if (generation === undefined) continue
      const isImprovement = generation.selectionFitness > bestObjective
      const isLast = i === result.generations.length - 1
      if (isImprovement) bestObjective = generation.selectionFitness
      if (!isImprovement && !generation.targetReached && !isLast) continue
      const learner =
        generation.learnerUpdates === 0
          ? ''
          : ` updates=${generation.learnerUpdates} samples=${generation.learnerSamples}`
      console.log(
        `  generation ${generation.generation.toString().padStart(3)} fitness=${generation.selectionFitness.toFixed(3)}${learner} elapsed=${(generation.elapsedMs / 1000).toFixed(2)}s${generation.targetReached ? ' TARGET' : ''}`
      )
    }
    if (result.firstSolvedGeneration === null) {
      console.log(
        `  stopped after ${result.evolvedGenerations} evolved generations without reaching the ${result.fitnessProfile} target`
      )
    } else {
      console.log(
        `  solved at generation ${result.firstSolvedGeneration} after ${result.evaluatedGenerations} population evaluations in ${((result.timeToSolveMs ?? 0) / 1000).toFixed(2)}s`
      )
    }
    console.log(
      `  inherited test fitness=${result.testFitness.toFixed(3)} survival=${result.testSurvivalReturn.toFixed(3)} v1=${result.testV1Return.toFixed(3)} over ${result.testEpisodes} unseen starts${result.testPolicySolved ? ' ROBUST SOLVED' : ''}`
    )
    console.log(
      `  test controls (${result.fitnessProfile}): random-actions=${result.testRandomBaselineFitness.toFixed(3)} teacher=${result.testTeacherBaselineFitness.toFixed(3)}`
    )
    console.log(`  total wall clock=${(result.elapsedMs / 1000).toFixed(2)}s`)
  }
}

const args = parseArgs(process.argv.slice(2))
const preset = (() => {
  if (args.preset === 'benchmark') {
    return {
      iterations: 100,
      populationSize: 100,
      initialMutations: 100,
      episodes: 100,
      testEpisodes: 1_000,
      fitnessProfile: 'stability' as const,
      startProfile: 'wide' as const,
      maxEpisodeSteps: 500,
    }
  }
  if (args.preset === 'audit') {
    return {
      iterations: 2,
      populationSize: 8,
      initialMutations: 50,
      episodes: 8,
      testEpisodes: 100,
      fitnessProfile: 'stability' as const,
      startProfile: 'wide' as const,
      maxEpisodeSteps: 500,
    }
  }
  return {
    iterations: 1,
    populationSize: 8,
    initialMutations: 2,
    episodes: 2,
    testEpisodes: 10,
    fitnessProfile: 'v1' as const,
    startProfile: 'v1' as const,
    maxEpisodeSteps: 64,
    threadCount: 1,
    taskCount: 8,
  }
})()

console.log(`CartPole-v1 integration oracle (${args.preset})`)
console.log(
  '  backprop=* is teacher-assisted behavior cloning; ppo=* is reward-driven'
)
console.log(
  '  generation 0 is the primed population; later generations follow selection/reproduction'
)
console.log(
  '  learner fitness scores the redeveloped post-adaptation policy; final inherited testing runs once'
)
console.log(
  '  stability fitness adds centered, low-velocity feedback; v1 remains an unmodified test score'
)

const results = await runCartPoleOracleMatrix({
  ...preset,
  algorithms: args.algorithms,
  modes: args.modes,
  seed: args.seed,
  ...(args.generations == null ? {} : { iterations: args.generations }),
  ...(args.populationSize == null
    ? {}
    : { populationSize: args.populationSize }),
  ...(args.initialMutations == null
    ? {}
    : { initialMutations: args.initialMutations }),
  ...(args.episodes == null ? {} : { episodes: args.episodes }),
  ...(args.testEpisodes == null ? {} : { testEpisodes: args.testEpisodes }),
  ...(args.maxEpisodeSteps == null
    ? {}
    : { maxEpisodeSteps: args.maxEpisodeSteps }),
  ...(args.fitnessProfile == null
    ? {}
    : { fitnessProfile: args.fitnessProfile }),
  ...(args.startProfile == null ? {} : { startProfile: args.startProfile }),
  ...(args.threadCount == null ? {} : { threadCount: args.threadCount }),
  ...(args.taskCount == null ? {} : { taskCount: args.taskCount }),
  stopOnTarget: !args.fixedWork && args.preset !== 'audit',
})
for (const result of results) printResult(result)

const hasStrictFailure = results.some(
  (result) =>
    result.status === 'failed' ||
    (args.preset === 'benchmark' &&
      result.status === 'completed' &&
      (!result.meetsModeObjective ||
        (!isBaldwinianMode(result.mode) && !result.testPolicySolved)))
)
if (args.strict && hasStrictFailure) {
  process.exitCode = 1
}

function isBaldwinianMode(mode: CartPoleOracleMode): boolean {
  return mode === 'backprop-baldwinian' || mode === 'ppo-baldwinian'
}
