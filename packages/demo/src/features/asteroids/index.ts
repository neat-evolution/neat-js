import { parseDemoMatrixArgs } from '../harness/demoMatrix.js'
import {
  ASTEROIDS_ACHIEVEMENT_SCORE,
  ASTEROIDS_FITNESS_NORMALIZER_SCORE,
  ASTEROIDS_LEARNING_REWARD_SCALE,
  ASTEROIDS_STANDARD_MAX_DECISION_STEPS,
} from './AsteroidsEnvironment.js'
import {
  ASTEROIDS_INPUT_ENCODING,
  ASTEROIDS_SCENE_INPUT_COUNT,
} from './AsteroidsRamScene.js'
import { runAsteroidsBaselines } from './asteroidsBaselines.js'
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
      episodes: 16,
      testEpisodes: 100,
      maxEpisodeSteps: ASTEROIDS_STANDARD_MAX_DECISION_STEPS,
      frameSkip: 4,
      maxNoops: 30,
    }
  : {
      iterations: 2,
      populationSize: 8,
      initialMutations: 50,
      episodes: 4,
      testEpisodes: 20,
      maxEpisodeSteps: 512,
      frameSkip: 4,
      maxNoops: 10,
      threadCount: 4,
      taskCount: 8,
    }

console.log(`Asteroids demo matrix (${args.full ? 'full' : 'smoke'})`)
console.log(
  `  methods=${args.algorithms.join(',')} modes=${args.modes.join(',')}`
)
console.log(
  `  observation=${ASTEROIDS_INPUT_ENCODING} (${ASTEROIDS_SCENE_INPUT_COUNT} features); 14-way categorical action; fitness=clamp(mean native score/${ASTEROIDS_FITNESS_NORMALIZER_SCORE}, 0, 1); achievement=${ASTEROIDS_ACHIEVEMENT_SCORE}`
)
console.log(
  '  every genome shares the same ordered, independently seeded games; each generation gets a fresh game pack'
)
console.log(
  `  training-games=${args.episodes ?? preset.episodes} held-out-games=${args.testEpisodes ?? preset.testEpisodes} max-decisions/game=${args.maxEpisodeSteps ?? preset.maxEpisodeSteps}`
)
if (args.modes.some((mode) => mode.startsWith('ppo-'))) {
  console.log(
    `  PPO reward=native score delta/${ASTEROIDS_LEARNING_REWARD_SCALE}; zero-reward transitions retained; --epochs repeats each rollout batch inside one organism lifetime`
  )
}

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
      ? 'achievement-not-reached'
      : `training-achievement-gen=${result.firstTargetGeneration}`
  const learning =
    result.ppoLearningBudget == null
      ? ''
      : ` ppo<=${result.ppoLearningBudget.maximumBatchesPerLifetime} batches×${result.ppoLearningBudget.epochsPerBatch} epochs`
  const work = result.learningWork
  const measuredWork =
    result.ppoLearningBudget == null
      ? ''
      : ` work=${work.learnerUpdates} updates/${work.learnerSamples} samples/${work.updatedParameters} moved zero-gradient=${work.zeroGradientUpdates} zero-displacement=${work.zeroDisplacementUpdates}`
  console.log(
    `  ${label} selection=${result.selectionFitness.toFixed(4)} raw=${result.selectionRawReturn.toFixed(1)} held-out=${result.inheritedTestFitness.toFixed(4)} raw=${result.inheritedTestRawReturn.toFixed(1)} ${solved}${learning}${measuredWork} evaluations=${result.evaluatedGenerations} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s`
  )
  let bestRawReturn = -Infinity
  for (let index = 0; index < result.generations.length; index++) {
    const generation = result.generations[index]
    if (generation == null) continue
    const improved = generation.rawReturn > bestRawReturn
    const last = index === result.generations.length - 1
    if (improved) bestRawReturn = generation.rawReturn
    if (!improved && !last && !generation.targetReached) continue
    console.log(
      `    gen ${generation.generation.toString().padStart(3)} best=${generation.rawReturn.toFixed(1)} mean-fitness=${generation.populationMeanFitness.toFixed(4)} median-fitness=${generation.populationMedianFitness.toFixed(4)} elapsed=${(generation.elapsedMs / 1000).toFixed(2)}s${generation.targetReached ? ' TARGET' : ''}`
    )
  }
  if (result.achievementConfirmed) {
    console.log('    ACHIEVEMENT CONFIRMED on held-out games')
  }
}

const resolvedTestEpisodes = args.testEpisodes ?? preset.testEpisodes
const resolvedMaxEpisodeSteps = args.maxEpisodeSteps ?? preset.maxEpisodeSteps
const resolvedFrameSkip = args.frameSkip ?? preset.frameSkip
const resolvedMaxNoops = args.maxNoops ?? preset.maxNoops
const baselines = await runAsteroidsBaselines({
  seed: args.seed,
  episodes: resolvedTestEpisodes,
  maxEpisodeSteps: resolvedMaxEpisodeSteps,
  frameSkip: resolvedFrameSkip,
  maxNoops: resolvedMaxNoops,
})
console.log(
  `  held-out controls: noop=${baselines.noopRawReturn.toFixed(1)} random=${baselines.randomRawReturn.toFixed(1)} games=${resolvedTestEpisodes}`
)

if (
  args.strict &&
  results.some(
    (result) =>
      result.status === 'failed' ||
      (args.full &&
        result.status === 'completed' &&
        !result.achievementConfirmed)
  )
) {
  process.exitCode = 1
}
