/**
 * Comparison demo: evolves every built-in algorithm side by side on the Iris
 * dataset.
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
  defaultEvolutionOptions,
  defaultPopulationOptions,
} from '@neat-evolution/evolution'
import {
  createModuleEvaluationTaskConfig,
  EvolutionSession,
} from '@neat-evolution/evolution-session'
import { createRNG } from '@neat-evolution/utils'
import { createDemoAlgorithmConfig, Methods } from '../../demo.js'

function parseArgs(argv: string[]) {
  const args = {
    iterations: 200,
    seconds: 0, // no time limit by default — run all iterations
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
console.log(`Evolution: ${args.iterations} iterations, seed=${args.seed}`)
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

async function runVariant(method: Methods): Promise<RunResult> {
  const fitnessLog: number[] = []
  const session = new EvolutionSession({
    ...createDemoAlgorithmConfig(method, dataset.dimensions.outputs),
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/dataset-environment',
    }),
    population: { options: { ...defaultPopulationOptions } },
    evolution: {
      ...defaultEvolutionOptions,
      iterations: args.iterations,
      secondsLimit: args.seconds,
      quiet: true,
      afterEvaluate: (population) => {
        fitnessLog.push(population.best()?.fitness ?? 0)
      },
    },
    rng: createRNG(args.seed),
  })

  const start = performance.now()
  try {
    const best = await session.evolve()
    const elapsedMs = performance.now() - start
    if (best == null) {
      throw new Error(`${method} evolution produced no champion`)
    }
    const predictions = session
      .organismToExecutor(best)
      .forwardBatch(dataset.testInputs)
    return {
      name: method,
      fitnessLog,
      bestFitness: best.fitness ?? 0,
      testFitness: environment.computeFitness(dataset.testTargets, predictions),
      testAccuracy: oneHotAccuracy(dataset.testTargets, predictions),
      elapsedMs,
    }
  } finally {
    await session.terminate()
  }
}

const results: RunResult[] = []
for (const method of Object.values(Methods)) {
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
printRow('Iteration', (r) => r.name)
console.log('-'.repeat(10 + results.length * colWidth))

const maxIters = Math.max(...results.map((r) => r.fitnessLog.length))
for (let i = 0; i < maxIters; i++) {
  if (i % 10 === 0 || i === maxIters - 1) {
    printRow(String(i), (r) => r.fitnessLog[i]?.toFixed(6))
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
