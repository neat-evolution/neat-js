import type { BuiltInEvolutionAlgorithmName } from '@neat-evolution/evolution-session'
import {
  CART_POLE_ORACLE_ALGORITHMS,
  CART_POLE_ORACLE_MODES,
  type CartPoleOracleAlgorithm,
  type CartPoleOracleMode,
  type CartPoleOracleResult,
  runCartPoleOracleMatrix,
} from './cartPoleOracle.js'

type Preset = 'smoke' | 'benchmark'

interface Args {
  preset: Preset
  algorithms: CartPoleOracleAlgorithm[]
  modes: CartPoleOracleMode[]
  seed: string
  strict: boolean
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    preset: 'smoke',
    algorithms: [...CART_POLE_ORACLE_ALGORITHMS],
    modes: [...CART_POLE_ORACLE_MODES],
    seed: 'project-05a-cartpole-v1',
    strict: false,
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--preset' && next) {
      if (next !== 'smoke' && next !== 'benchmark') {
        throw new Error(`Unknown CartPole preset: ${next}`)
      }
      args.preset = next
      i++
    } else if (arg === '--algorithm' && next) {
      args.algorithms =
        next === 'all'
          ? [...CART_POLE_ORACLE_ALGORITHMS]
          : [parseAlgorithm(next)]
      i++
    } else if (arg === '--mode' && next) {
      args.modes =
        next === 'all' ? [...CART_POLE_ORACLE_MODES] : [parseMode(next)]
      i++
    } else if (arg === '--seed' && next) {
      args.seed = next
      i++
    } else if (arg === '--strict') {
      args.strict = true
    }
  }
  return args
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

function printResult(result: CartPoleOracleResult): void {
  const label = `${result.algorithm}/${result.mode}`.padEnd(42)
  if (result.status === 'unsupported') {
    console.log(`${label} unsupported: ${result.reason}`)
  } else if (result.status === 'failed') {
    console.log(`${label} failed: ${result.error}`)
  } else {
    console.log(
      `${label} selection=${result.selectionFitness.toFixed(1).padStart(6)} inherited=${result.inheritedPolicyReturn.toFixed(1).padStart(6)} random=${result.randomBaselineReturn.toFixed(1).padStart(5)} teacher=${result.teacherBaselineReturn.toFixed(1).padStart(5)}${result.solved ? ' SOLVED' : ''}`
    )
  }
}

const args = parseArgs(process.argv.slice(2))
const preset =
  args.preset === 'benchmark'
    ? {
        iterations: 100,
        populationSize: 100,
        initialMutations: 100,
        episodes: 8,
        maxEpisodeSteps: 500,
      }
    : {
        iterations: 1,
        populationSize: 8,
        initialMutations: 2,
        episodes: 2,
        maxEpisodeSteps: 64,
        threadCount: 1,
        taskCount: 8,
      }

console.log(`CartPole-v1 integration oracle (${args.preset})`)
console.log(
  '  backprop=* is teacher-assisted behavior cloning; ppo=* is reward-driven'
)
console.log(
  '  selection is lifetime evaluation fitness; inherited is the genome rebuilt without learning'
)

const results = await runCartPoleOracleMatrix({
  ...preset,
  algorithms: args.algorithms,
  modes: args.modes,
  seed: args.seed,
})
for (const result of results) printResult(result)

if (args.strict && results.some((result) => result.status === 'failed')) {
  process.exitCode = 1
}
