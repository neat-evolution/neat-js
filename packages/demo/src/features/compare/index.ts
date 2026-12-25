/**
 * Comparison demo: evolves every algorithm side by side on the Iris dataset.
 *
 * Every variant starts from the same seed and is selected on the training
 * split. The champions are then scored on the held-out test split.
 *
 * Usage:
 *   yarn workspace @neat-evolution/demo compare [--iterations N] [--seconds N] [--seed VALUE]
 */

import {
  DatasetEnvironment,
  defaultDatasetOptions,
  loadDataset,
  oneHotAccuracy,
} from '@neat-evolution/dataset-environment'
import {
  championExecutor,
  EvolutionSession,
} from '@neat-evolution/evolution-session'
import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'

import { createDemoGenomeOptions } from '../../demo.js'
import { createDatasetWorker } from '../../workers.js'

function parseArgs(argv: string[]) {
  const args = {
    iterations: 200,
    seconds: 0, // no time limit by default — run all generations
    seed: 'compare',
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

console.log('=== Algorithm Comparison ===')
console.log(`Evolution: ${args.iterations} generations, seed=${args.seed}`)
if (args.seconds > 0) {
  console.log(`Time limit: ${args.seconds}s per run`)
}

const dataset = await loadDataset({
  ...defaultDatasetOptions,
  dataset: new URL('../../../../generated/iris', import.meta.url).pathname,
  validationFraction: 0.1,
  testFraction: 0.1,
})
const environment = new DatasetEnvironment(dataset)

console.log(
  `Dataset: iris (${dataset.trainingCount} train, ${dataset.validationCount} val, ${dataset.testCount} test)`
)
console.log('Fitness: training split | Final: test split')
console.log()

interface RunResult {
  name: string
  fitnessLog: number[]
  bestFitness: number
  testFitness: number
  testAccuracy: number
  elapsedMs: number
}

async function runVariant(method: AlgorithmName): Promise<RunResult> {
  const fitnessLog: number[] = []
  const algorithm = algorithms[method]
  const session = new EvolutionSession({
    algorithm,
    environment,
    createWorker: createDatasetWorker,
    genomeOptions: createDemoGenomeOptions(method, dataset.dimensions.outputs),
    seed: args.seed,
    onGeneration: ({ champion }) => void fitnessLog.push(champion.fitness),
  })

  const start = performance.now()
  await session.evolve({
    generations: args.iterations,
    ...(args.seconds > 0 ? { secondsLimit: args.seconds } : {}),
  })
  const elapsedMs = performance.now() - start
  const best = session.checkpoint?.best
  if (best == null) throw new Error(`${method} produced no champion`)
  const predictions = championExecutor(algorithm, best).forwardBatch(
    dataset.testInputs
  )
  return {
    name: method,
    fitnessLog,
    bestFitness: best.fitness,
    testFitness: environment.computeFitness(dataset.testTargets, predictions),
    testAccuracy: oneHotAccuracy(dataset.testTargets, predictions),
    elapsedMs,
  }
}

const results: RunResult[] = []
for (const method of Object.keys(algorithms) as AlgorithmName[]) {
  console.log(`Running: ${method}...`)
  const result = await runVariant(method)
  console.log(
    `  Done: ${result.bestFitness.toFixed(6)} in ${(result.elapsedMs / 1000).toFixed(1)}s`
  )
  results.push(result)
}

const colWidth = 16

function printRow(
  label: string,
  format: (result: RunResult) => string | undefined
): void {
  const cells = results.map((r) => (format(r) ?? '').padStart(colWidth))
  console.log(`${label.padEnd(10)}${cells.join('')}`)
}

console.log()
console.log('=== Fitness by Generation (training split) ===')
console.log()
printRow('Gen', (r) => r.name)
console.log('-'.repeat(10 + results.length * colWidth))

const maxIters = Math.max(...results.map((r) => r.fitnessLog.length))
for (let i = 0; i < maxIters; i++) {
  if (i % 10 === 0 || i === maxIters - 1) {
    printRow(String(i + 1), (r) => r.fitnessLog[i]?.toFixed(6))
  }
}

console.log()
printRow('Best', (r) => r.bestFitness.toFixed(6))
printRow('Time', (r) => `${(r.elapsedMs / 1000).toFixed(1)}s`)
printRow('ms/iter', (r) => (r.elapsedMs / r.fitnessLog.length).toFixed(1))

console.log()
console.log('=== Champions on the Test Set (held-out, unseen data) ===')
console.log()
for (const result of results) {
  console.log(
    `${result.name.padEnd(14)} fitness: ${result.testFitness.toFixed(6)}  accuracy: ${(result.testAccuracy * 100).toFixed(1)}%`
  )
}
