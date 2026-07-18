import { parseDemoMatrixArgs } from '../harness/demoMatrix.js'
import { type IrisOracleRunOptions, runIrisOracleMatrix } from './irisOracle.js'

const args = parseDemoMatrixArgs('iris', process.argv.slice(2))
if (args.algorithms.length === 0) process.exit(0)

const preset = args.full
  ? {
      iterations: 500,
      populationSize: 100,
      initialMutations: 100,
      epochs: 10,
    }
  : {
      iterations: 1,
      populationSize: 8,
      initialMutations: 20,
      epochs: 1,
      threadCount: 1,
      taskCount: 8,
    }

console.log(`Iris demo matrix (${args.full ? 'full' : 'smoke'})`)
console.log(
  `  methods=${args.algorithms.join(',')} modes=${args.modes.join(',')}`
)
console.log(
  '  vanilla selects on the training split; backprop trains there and selects on validation; inherited-test is held out'
)
console.log(
  '  Baldwinian selection includes lifetime learning, but inherited-test intentionally rebuilds the unlearned genome'
)

const results = await runIrisOracleMatrix({
  ...preset,
  algorithms: args.algorithms,
  modes: args.modes as IrisOracleRunOptions['mode'][],
  seed: args.seed,
  ...(args.generations == null ? {} : { iterations: args.generations }),
  ...(args.populationSize == null
    ? {}
    : { populationSize: args.populationSize }),
  ...(args.initialMutations == null
    ? {}
    : { initialMutations: args.initialMutations }),
  ...(args.epochs == null ? {} : { epochs: args.epochs }),
  ...(args.learningRate == null ? {} : { learningRate: args.learningRate }),
  ...(args.threadCount == null ? {} : { threadCount: args.threadCount }),
  ...(args.taskCount == null ? {} : { taskCount: args.taskCount }),
  stopOnTarget: args.full && !args.fixedWork,
})

for (const result of results) {
  const label = `${result.algorithm}/${result.mode}`.padEnd(38)
  if (result.status === 'failed') {
    console.log(`  ${label} FAILED ${result.error}`)
    continue
  }
  const solved =
    result.firstTargetGeneration == null
      ? 'not-solved'
      : `solved-gen=${result.firstTargetGeneration}`
  const work = result.learningWork
  console.log(
    `  ${label} selection=${result.selectionFitness.toFixed(4)} inherited-test=${result.inheritedTestFitness.toFixed(4)} ${solved} work=${work.learnerUpdates} updates/${work.learnerSamples} samples/${work.updatedParameters} moved redevelopment=${work.fullRedevelopments} evaluations=${result.evaluatedGenerations} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s`
  )
}

if (args.strict && results.some((result) => result.status === 'failed')) {
  process.exitCode = 1
}
