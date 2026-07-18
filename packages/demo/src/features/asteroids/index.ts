import { parseDemoMatrixArgs } from '../harness/demoMatrix.js'
import {
  type AsteroidsMode,
  runAsteroidsOracleMatrix,
} from './asteroidsOracle.js'

const args = parseDemoMatrixArgs('asteroids', process.argv.slice(2))
if (args.algorithms.length === 0) process.exit(0)

const preset = args.full
  ? {
      iterations: 500,
      populationSize: 32,
      initialMutations: 100,
      episodes: 8,
      testEpisodes: 20,
      maxEpisodeSteps: 2_048,
      frameSkip: 4,
      maxNoops: 30,
    }
  : {
      iterations: 1,
      populationSize: 4,
      initialMutations: 20,
      episodes: 1,
      testEpisodes: 2,
      maxEpisodeSteps: 128,
      frameSkip: 4,
      maxNoops: 10,
      threadCount: 1,
      taskCount: 4,
    }

console.log(`Asteroids demo matrix (${args.full ? 'full' : 'smoke'})`)
console.log(
  `  methods=${args.algorithms.join(',')} modes=${args.modes.join(',')}`
)
console.log(
  '  observation=ram-egocentric-v1 (66 features); native ALE reward, clipped PPO reward, normalized evolutionary fitness'
)
console.log(
  '  each population shares fresh emulator seeds; inherited-test uses fixed unseen seeds'
)
console.log(
  '  PPO retains zero-reward transitions; --epochs repeats each rollout batch inside one organism lifetime'
)

const results = await runAsteroidsOracleMatrix({
  ...preset,
  algorithms: args.algorithms,
  modes: args.modes as AsteroidsMode[],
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
  ...(args.frameSkip == null ? {} : { frameSkip: args.frameSkip }),
  ...(args.maxNoops == null ? {} : { maxNoops: args.maxNoops }),
  ...(args.threadCount == null ? {} : { threadCount: args.threadCount }),
  ...(args.taskCount == null ? {} : { taskCount: args.taskCount }),
  ...(args.learningRate == null ? {} : { learningRate: args.learningRate }),
  ...(args.epochs == null ? {} : { ppoEpochs: args.epochs }),
  ...(args.batchTransitions == null
    ? {}
    : { batchTransitions: args.batchTransitions }),
  ...(args.minibatchSize == null ? {} : { minibatchSize: args.minibatchSize }),
  ...(args.rolloutLength == null ? {} : { rolloutLength: args.rolloutLength }),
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
      : `target-gen=${result.firstTargetGeneration}`
  const learning =
    result.ppoLearningBudget == null
      ? ''
      : ` ppo<=${result.ppoLearningBudget.maximumBatchesPerLifetime} batches×${result.ppoLearningBudget.epochsPerBatch} epochs`
  const work = result.learningWork
  const measuredWork = ` work=${work.learnerUpdates} updates/${work.learnerSamples} samples/${work.updatedParameters} moved zero-gradient=${work.zeroGradientUpdates} zero-displacement=${work.zeroDisplacementUpdates}`
  console.log(
    `  ${label} selection=${result.selectionFitness.toFixed(4)} raw=${result.selectionRawReturn.toFixed(1)} inherited-test=${result.inheritedTestFitness.toFixed(4)} raw=${result.inheritedTestRawReturn.toFixed(1)} ${solved}${learning}${measuredWork} evaluations=${result.evaluatedGenerations} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s`
  )
}

if (
  args.strict &&
  results.some(
    (result) =>
      result.status === 'failed' ||
      (args.full &&
        result.status === 'completed' &&
        result.firstTargetGeneration == null)
  )
) {
  process.exitCode = 1
}
