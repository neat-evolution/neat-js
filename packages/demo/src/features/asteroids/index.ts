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
      episodes: 4,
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
  `  observation=${args.observation ?? 'ram'} native ALE reward, clipped PPO reward, normalized evolutionary fitness`
)
console.log(
  '  each population shares fresh emulator seeds; inherited-test uses fixed unseen seeds'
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
  ...(args.observation == null ? {} : { observation: args.observation }),
  ...(args.threadCount == null ? {} : { threadCount: args.threadCount }),
  ...(args.taskCount == null ? {} : { taskCount: args.taskCount }),
  ...(args.learningRate == null ? {} : { learningRate: args.learningRate }),
  stopOnTarget: args.full && !args.fixedWork,
})

for (const result of results) {
  const label = `${result.algorithm}/${result.mode}`.padEnd(38)
  if (result.status !== 'completed') {
    console.log(
      `  ${label} ${result.status.toUpperCase()} ${result.reason ?? result.error ?? ''}`
    )
    continue
  }
  const solved =
    result.firstSolvedGeneration == null
      ? 'not-solved'
      : `target-gen=${result.firstSolvedGeneration}`
  console.log(
    `  ${label} selection=${result.selectionFitness.toFixed(4)} raw=${result.selectionRawReturn.toFixed(1)} inherited-test=${result.inheritedTestFitness.toFixed(4)} raw=${result.inheritedTestRawReturn.toFixed(1)} ${solved} evaluations=${result.evaluatedGenerations} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s`
  )
}

if (
  args.strict &&
  results.some(
    (result) =>
      result.status === 'failed' ||
      (args.full &&
        result.status === 'completed' &&
        result.firstSolvedGeneration == null)
  )
) {
  process.exitCode = 1
}
