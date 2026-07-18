import { parseDemoMatrixArgs } from '../harness/demoMatrix.js'
import {
  CART_POLE_FITNESS_PROFILES,
  CART_POLE_START_PROFILES,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
} from './CartPole.js'
import {
  type CartPoleOracleMode,
  type CartPoleOracleResult,
  runCartPoleOracleMatrix,
} from './cartPoleOracle.js'

function parseFitnessProfile(
  value?: string
): CartPoleFitnessProfile | undefined {
  if (value == null) return undefined
  if (CART_POLE_FITNESS_PROFILES.includes(value as CartPoleFitnessProfile)) {
    return value as CartPoleFitnessProfile
  }
  throw new Error(`Unknown CartPole fitness profile: ${value}`)
}

function parseStartProfile(value?: string): CartPoleStartProfile | undefined {
  if (value == null) return undefined
  if (CART_POLE_START_PROFILES.includes(value as CartPoleStartProfile)) {
    return value as CartPoleStartProfile
  }
  throw new Error(`Unknown CartPole start profile: ${value}`)
}

function printResult(result: CartPoleOracleResult): void {
  const label = `${result.algorithm}/${result.mode}`
  if (result.status === 'unsupported') {
    console.log(`  ${label.padEnd(38)} UNSUPPORTED ${result.reason}`)
    return
  }
  if (result.status === 'failed') {
    console.log(`  ${label.padEnd(38)} FAILED ${result.error}`)
    return
  }

  const solved =
    result.firstSolvedGeneration == null
      ? 'not solved'
      : `solved generation ${result.firstSolvedGeneration}`
  console.log(
    `\n${label} — ${solved}, ${(result.elapsedMs / 1000).toFixed(2)}s wall clock`
  )
  console.log(
    `  selection=${result.selectionFitness.toFixed(3)} inherited-test=${result.testFitness.toFixed(3)} v1=${result.testV1Return.toFixed(3)} generations=${result.evolvedGenerations}`
  )
  console.log(
    `  train=${result.trainingEpisodes} fresh shared starts/evaluation test=${result.testEpisodes} fixed unseen starts population=${result.populationSize} priming=${result.initialMutations}`
  )
  let best = -Infinity
  for (let index = 0; index < result.generations.length; index++) {
    const generation = result.generations[index]
    if (generation == null) continue
    const improved = generation.selectionFitness > best
    const isLast = index === result.generations.length - 1
    if (improved) best = generation.selectionFitness
    if (!improved && !isLast && !generation.targetReached) continue
    const learning =
      generation.learnerUpdates === 0
        ? ''
        : ` updates=${generation.learnerUpdates} samples=${generation.learnerSamples}`
    console.log(
      `  gen ${generation.generation.toString().padStart(3)} fitness=${generation.selectionFitness.toFixed(3)}${learning} elapsed=${(generation.elapsedMs / 1000).toFixed(2)}s${generation.targetReached ? ' TARGET' : ''}`
    )
  }
  console.log(
    `  controls random=${result.testRandomBaselineFitness.toFixed(3)} teacher=${result.testTeacherBaselineFitness.toFixed(3)}${result.testPolicySolved ? ' ROBUST SOLVED' : ''}`
  )
}

const args = parseDemoMatrixArgs('cartpole', process.argv.slice(2))
if (args.algorithms.length === 0) process.exit(0)

const preset = args.full
  ? {
      iterations: 500,
      populationSize: 100,
      initialMutations: 100,
      episodes: 10,
      testEpisodes: 100,
      fitnessProfile: 'stability' as const,
      startProfile: 'wide' as const,
      maxEpisodeSteps: 500,
    }
  : {
      iterations: 1,
      populationSize: 8,
      initialMutations: 20,
      episodes: 2,
      testEpisodes: 10,
      fitnessProfile: 'v1' as const,
      startProfile: 'v1' as const,
      maxEpisodeSteps: 64,
      threadCount: 1,
      taskCount: 8,
    }

console.log(`CartPole demo matrix (${args.full ? 'full' : 'smoke'})`)
console.log(
  `  methods=${args.algorithms.join(',')} modes=${args.modes.join(',')}`
)
console.log(
  '  generation 0 is the primed population; later generations follow reproduction'
)
console.log(
  '  backprop uses teacher-assisted behavior cloning; PPO learns only from reward'
)
console.log(
  '  learned selection fitness belongs to the frozen redeveloped candidate'
)

const fitnessProfile = parseFitnessProfile(args.fitnessProfile)
const startProfile = parseStartProfile(args.startProfile)
const results = await runCartPoleOracleMatrix({
  ...preset,
  algorithms: args.algorithms,
  modes: args.modes as CartPoleOracleMode[],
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
  ...(fitnessProfile == null ? {} : { fitnessProfile }),
  ...(startProfile == null ? {} : { startProfile }),
  ...(args.threadCount == null ? {} : { threadCount: args.threadCount }),
  ...(args.taskCount == null ? {} : { taskCount: args.taskCount }),
  stopOnTarget: args.full && !args.fixedWork,
})
for (const result of results) printResult(result)

const hasStrictFailure = results.some(
  (result) =>
    result.status === 'failed' ||
    (args.full &&
      result.status === 'completed' &&
      (!result.meetsModeObjective ||
        (!isBaldwinianMode(result.mode) && !result.testPolicySolved)))
)
if (args.strict && hasStrictFailure) process.exitCode = 1

function isBaldwinianMode(mode: CartPoleOracleMode): boolean {
  return mode === 'backprop-baldwinian' || mode === 'ppo-baldwinian'
}
