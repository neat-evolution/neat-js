/**
 * HyperNEAT family comparison demo: evolves all three HyperNEAT variants on
 * the Iris training split from the same seed.
 *
 * DES-HyperNEAT is run twice: with useBias=false (default) and useBias=true.
 *
 * Usage:
 *   yarn workspace @neat-evolution/demo compare-hyperneat [--iterations N] [--seconds N] [--seed VALUE]
 */

import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  DatasetEnvironment,
  type DatasetOptions,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import {
  defaultDESHyperNEATGenomeOptions,
  defaultTopologyConfigOptions,
} from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  EvolutionSession,
  type EvolutionSessionOptions,
} from '@neat-evolution/evolution-session'
import { defaultHyperNEATGenomeOptions } from '@neat-evolution/hyperneat'
import { createRNG } from '@neat-evolution/utils'

// --- Argument parsing ---

function parseArgs(argv: string[]) {
  const args = {
    iterations: 50,
    seconds: 0,
    seed: 'compare-hyperneat',
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--iterations' && next) {
      args.iterations = Number(next)
      i++
    } else if (arg === '--seconds' && next) {
      args.seconds = Number(next)
      i++
    } else if (arg === '--seed' && next) {
      args.seed = next
      i++
    }
  }

  return args
}

const args = parseArgs(process.argv.slice(2))

console.log('=== HyperNEAT Family Comparison ===')
console.log(`Evolution: ${args.iterations} iterations`)
console.log(`Seed: ${args.seed}`)
if (args.seconds > 0) {
  console.log(`Time limit: ${args.seconds}s per run`)
}
console.log()

// --- Load dataset ---

const datasetOptions: DatasetOptions = {
  ...defaultDatasetOptions,
  dataset: new URL('../../../../generated/iris', import.meta.url).pathname,
  validationFraction: 0.1,
  testFraction: 0.1,
}

const dataset = await loadDataset(datasetOptions)

console.log(
  `Dataset: iris (${dataset.trainingCount} train, ${dataset.validationCount} val, ${dataset.testCount} test)`
)
console.log('Fitness: training split')
console.log()

const environment = new DatasetEnvironment(dataset)

// --- Types ---

type AlgorithmName = 'HyperNEAT' | 'ES-HyperNEAT' | 'DES-HyperNEAT'

interface RunResult {
  name: string
  fitnessLog: number[]
  bestFitness: number
  elapsedMs: number
}

const TASK_MODULE_SPECIFIER = '@neat-evolution/dataset-environment'

// --- Per-algorithm genome options ---

// Shared substrate overrides for Iris.
// Iris: 4 inputs, 3 outputs (one-hot). Softmax output, Tanh hidden.
// Default hiddenActivation is Activation.None (identity) — we override to Tanh
// for nonlinearity in the substrate hidden layer.
// CPPN activations use the defaults (Step and Abs already excluded).
const sharedOverrides = {
  hiddenActivation: Activation.Tanh,
  outputActivation: [[3, Activation.Softmax]] as const,
  weightThreshold: 0.1,
}

// HyperNEAT: fixed substrate with 1 hidden layer of 4 nodes
const hnOptions = {
  ...defaultHyperNEATGenomeOptions,
  ...sharedOverrides,
  hiddenLayerSizes: [4],
}

// ES-HyperNEAT: discovered topology, same substrate activation overrides
const esOptions = {
  ...defaultESHyperNEATGenomeOptions,
  ...sharedOverrides,
}

// DES-HyperNEAT: per-CPPN substrate, needs topology + cppn config data
const desOptions = {
  ...defaultDESHyperNEATGenomeOptions,
  ...sharedOverrides,
}
const desOptionsBias = {
  ...desOptions,
  useBias: true,
}
const desConfigData = {
  neat: defaultTopologyConfigOptions,
  cppn: defaultNEATConfigOptions,
}

// --- Run variant ---

async function runVariant(
  name: string,
  algorithmName: AlgorithmName,
  genomeOptionsOverrides?: EvolutionSessionOptions['algorithm']['genomeOptions'],
  configDataOverride?: EvolutionSessionOptions['algorithm']['configData']
): Promise<RunResult> {
  // Create a fresh RNG from the same seed for each variant so initial
  // populations and mutation sequences are deterministic and comparable.
  const rootRng = createRNG(args.seed)

  const fitnessLog: number[] = []

  const sessionOptions: EvolutionSessionOptions = {
    algorithm: {
      name: algorithmName,
      ...(genomeOptionsOverrides != null
        ? { genomeOptions: genomeOptionsOverrides }
        : {}),
      ...(configDataOverride != null ? { configData: configDataOverride } : {}),
    },
    task: {
      kind: 'module',
      descriptor: environment,
      moduleSpecifier: TASK_MODULE_SPECIFIER,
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
        const best = population.best()
        fitnessLog.push(best?.fitness ?? 0)
      },
    },
    rng: rootRng,
  }

  const session = new EvolutionSession(sessionOptions)

  const start = performance.now()
  try {
    const best = await session.evolve()
    const elapsedMs = performance.now() - start

    return {
      name,
      fitnessLog,
      bestFitness: best?.fitness ?? 0,
      elapsedMs,
    }
  } finally {
    await session.terminate()
  }
}

function logResult(result: RunResult) {
  console.log(
    `  Done: ${result.bestFitness.toFixed(6)} in ${(result.elapsedMs / 1000).toFixed(1)}s`
  )
}

// --- Run all variants ---

const results: RunResult[] = []
for (const [name, algorithmName, genomeOptions, configData] of [
  ['HyperNEAT', 'HyperNEAT', hnOptions, undefined],
  ['ES-HyperNEAT', 'ES-HyperNEAT', esOptions, undefined],
  ['DES-HyperNEAT', 'DES-HyperNEAT', desOptions, desConfigData],
  ['DES+bias', 'DES-HyperNEAT', desOptionsBias, desConfigData],
] as const) {
  console.log(`Running: ${name}...`)
  const result = await runVariant(
    name,
    algorithmName,
    genomeOptions,
    configData
  )
  logResult(result)
  results.push(result)
}

// --- Fitness table ---

console.log()
console.log('=== Fitness by Generation ===')
console.log()

const colWidth = 16
console.log(
  `${'Iter'.padEnd(6)}${results.map((r) => r.name.padStart(colWidth)).join('')}`
)
console.log('-'.repeat(6 + results.length * colWidth))

const maxIters = Math.max(...results.map((r) => r.fitnessLog.length))
for (let i = 0; i < maxIters; i++) {
  if (i % 10 !== 0 && i !== maxIters - 1) continue
  const cols = results
    .map((r) => (r.fitnessLog[i]?.toFixed(6) ?? '').padStart(colWidth))
    .join('')
  console.log(`${String(i).padEnd(6)}${cols}`)
}
console.log()

// --- Summary table ---

console.log('=== Summary ===')
console.log()

const nameWidth = 18
console.log(
  `${'Variant'.padEnd(nameWidth)}${'Best'.padStart(12)}${'Time'.padStart(10)}${'ms/iter'.padStart(10)}`
)
console.log('-'.repeat(nameWidth + 32))

for (const result of results) {
  const itersRun = result.fitnessLog.length
  const timePerIter = result.elapsedMs / itersRun
  console.log(
    `${result.name.padEnd(nameWidth)}${result.bestFitness.toFixed(6).padStart(12)}${`${(result.elapsedMs / 1000).toFixed(1)}s`.padStart(10)}${`${timePerIter.toFixed(0)}ms`.padStart(10)}`
  )
}
