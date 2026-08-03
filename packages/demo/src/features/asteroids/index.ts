import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { dirname, resolve } from 'node:path'
import { parseDemoMatrixArgs } from '../harness/demoMatrix.js'
import { ASTEROIDS_LEARNING_REWARD_SCALE } from './AsteroidsEnvironment.js'
import {
  ASTEROIDS_COMPLETE_POLICY_ENCODING,
  ASTEROIDS_LEGACY_POLICY_ENCODING,
  type AsteroidsPolicyEncoding,
  asteroidsPolicyInputCount,
  parseAsteroidsPolicyEncoding,
} from './AsteroidsPolicyObservation.js'
import { parseAsteroidsScoreProfile } from './AsteroidsScoreProfile.js'
import {
  type AsteroidsMode,
  type AsteroidsOracleCompletedResult,
  type AsteroidsOracleResult,
  runAsteroidsOracleMatrix,
} from './asteroidsOracle.js'
import {
  type AsteroidsPolicyStudySummary,
  createAsteroidsPolicyStudySummary,
} from './asteroidsPolicyStudy.js'
import {
  type AsteroidsPPOStudySummary,
  createAsteroidsPPOStudySummary,
} from './asteroidsPPOStudy.js'
import { ASTEROIDS_SEPARATED_ACTOR_INITIAL_MUTATIONS } from './SeparatedActorESHyperNEATAlgorithm.js'

const args = parseDemoMatrixArgs('asteroids', process.argv.slice(2))
if (args.algorithms.length === 0) process.exit(0)

const scoreProfile = parseAsteroidsScoreProfile(
  args.fitnessProfile,
  args.full ? 'development' : 'smoke'
)
const observationEncodings: AsteroidsPolicyEncoding[] =
  args.observationProfile === 'compare'
    ? [ASTEROIDS_LEGACY_POLICY_ENCODING, ASTEROIDS_COMPLETE_POLICY_ENCODING]
    : [parseAsteroidsPolicyEncoding(args.observationProfile)]
validatePPOStudyArgs()
const preset = args.calibrate
  ? {
      iterations: 0,
      populationSize: 16,
      initialMutations: 50,
      episodes: 32,
      validationEpisodes: 4,
      testEpisodes: 4,
      maxEpisodeSteps: 4_096,
      frameSkip: 4,
      maxNoops: 30,
    }
  : args.full
    ? {
        iterations: 50,
        populationSize: 32,
        initialMutations: 100,
        episodes: scoreProfile.episodes,
        validationEpisodes: scoreProfile.validationEpisodes,
        testEpisodes: scoreProfile.testEpisodes,
        maxEpisodeSteps: scoreProfile.maxEpisodeSteps,
        frameSkip: 4,
        maxNoops: 30,
      }
    : {
        iterations: 2,
        populationSize: 8,
        initialMutations: 50,
        episodes: scoreProfile.episodes,
        validationEpisodes: scoreProfile.validationEpisodes,
        testEpisodes: scoreProfile.testEpisodes,
        maxEpisodeSteps: scoreProfile.maxEpisodeSteps,
        frameSkip: 4,
        maxNoops: 10,
        threadCount: 4,
        taskCount: 8,
      }

const resolved = {
  iterations: args.generations ?? preset.iterations,
  populationSize: args.populationSize ?? preset.populationSize,
  initialMutations:
    args.initialMutations ??
    (args.criticArchitecture === 'separate-fixed-topology'
      ? ASTEROIDS_SEPARATED_ACTOR_INITIAL_MUTATIONS
      : preset.initialMutations),
  episodes: args.episodes ?? preset.episodes,
  validationEpisodes: args.validationEpisodes ?? preset.validationEpisodes,
  testEpisodes: args.testEpisodes ?? preset.testEpisodes,
  maxEpisodeSteps: args.maxEpisodeSteps ?? preset.maxEpisodeSteps,
  frameSkip: args.frameSkip ?? preset.frameSkip,
  maxNoops: args.maxNoops ?? preset.maxNoops,
  threadCount: args.threadCount ?? preset.threadCount,
  taskCount: args.taskCount ?? preset.taskCount,
}

console.log(
  `Asteroids demo matrix (${args.calibrate ? 'calibration' : args.full ? 'full' : 'smoke'})`
)
console.log(
  `  methods=${args.algorithms.join(',')} modes=${args.modes.join(',')}`
)
console.log(
  `  paired-runs=${args.runCount} base-seed=${args.seed} score-profile=${scoreProfile.name}`
)
console.log(`  variation=${args.variationProfile ?? 'standard'}`)
console.log(`  critic=${args.criticArchitecture ?? 'shared-phenotype'}`)
console.log(
  `  observations=${observationEncodings.map((encoding) => `${encoding} (${asteroidsPolicyInputCount(encoding)} features)`).join(',')}; 14-way categorical action`
)
console.log(
  `  fitness=clamp(mean native score/${scoreProfile.fitnessNormalizerScore}, 0, 1); achievement=${scoreProfile.achievementScore ?? 'none'}`
)
console.log(
  '  every genome shares the same ordered game pack within a generation; each generation gets a fresh pack'
)
console.log(
  '  detached generation champions are selected after evolution on one common validation pack; held-out test never selects a candidate'
)
console.log(
  '  execution is fixed-work; a changing training pack may record a target crossing but cannot stop before common-pack validation'
)
console.log(
  `  training-games=${resolved.episodes} validation-games=${resolved.validationEpisodes} held-out-games=${resolved.testEpisodes} max-decisions/game=${resolved.maxEpisodeSteps} frame-skip=${resolved.frameSkip}`
)
console.log(
  `  generations=${resolved.iterations} population=${resolved.populationSize} initial-mutations=${resolved.initialMutations} threads=${resolved.threadCount ?? 'auto'} tasks=${resolved.taskCount ?? 'population'}`
)
printMaximumWork()
if (args.modes.some((mode) => mode.startsWith('ppo-'))) {
  console.log(
    `  PPO reward=native score delta/${ASTEROIDS_LEARNING_REWARD_SCALE}; zero-reward transitions retained; --epochs repeats each rollout batch inside one organism lifetime`
  )
}

const results: Array<{
  run: number
  seed: string
  result: AsteroidsOracleResult
}> = []
for (let run = 0; run < args.runCount; run++) {
  const seed = args.runCount === 1 ? args.seed : `${args.seed}:run:${run}`
  if (args.runCount > 1) {
    console.log(`run=${run + 1}/${args.runCount} seed=${seed}`)
  }
  for (const observationEncoding of observationEncodings) {
    const runResults = await runAsteroidsOracleMatrix({
      ...preset,
      algorithms: args.algorithms,
      modes: args.modes as AsteroidsMode[],
      seed,
      scoreProfile: scoreProfile.name,
      observationEncoding,
      iterations: resolved.iterations,
      populationSize: resolved.populationSize,
      initialMutations: resolved.initialMutations,
      episodes: resolved.episodes,
      validationEpisodes: resolved.validationEpisodes,
      testEpisodes: resolved.testEpisodes,
      maxEpisodeSteps: resolved.maxEpisodeSteps,
      frameSkip: resolved.frameSkip,
      maxNoops: resolved.maxNoops,
      ...(resolved.threadCount == null
        ? {}
        : { threadCount: resolved.threadCount }),
      ...(resolved.taskCount == null ? {} : { taskCount: resolved.taskCount }),
      ...(args.learningRate == null ? {} : { learningRate: args.learningRate }),
      ...(args.valueLossCoefficient == null
        ? {}
        : { valueLossCoefficient: args.valueLossCoefficient }),
      ...(args.criticArchitecture == null
        ? {}
        : { criticArchitecture: args.criticArchitecture }),
      variation: args.variationProfile ?? 'standard',
      ...(args.epochs == null ? {} : { ppoEpochs: args.epochs }),
      ...(args.batchTransitions == null
        ? {}
        : { batchTransitions: args.batchTransitions }),
      ...(args.minibatchSize == null
        ? {}
        : { minibatchSize: args.minibatchSize }),
      ...(args.rolloutLength == null
        ? {}
        : { rolloutLength: args.rolloutLength }),
      // Generation packs change, so a training-pack threshold cannot safely stop
      // Asteroids before post-run common-pack validation.
      stopOnTarget: false,
      collectWorkloadCalibration: args.calibrate,
      onGeneration: ({ algorithm, mode, generation }) => {
        console.log(
          `    ${`${algorithm}/${mode}/${observationEncoding}`.padEnd(62)} gen=${generation.generation.toString().padStart(3)} best=${generation.rawReturn.toFixed(1)} mean-fitness=${generation.populationMeanFitness.toFixed(4)} median-fitness=${generation.populationMedianFitness.toFixed(4)} decisions=${generation.meanDecisionSteps.toFixed(0)} terminal=${generation.naturalTerminations}/${generation.aleTruncations}/${generation.decisionCapTruncations} species=${generation.activeSpecies}/${generation.effectiveSpecies.toFixed(1)} elapsed=${(generation.elapsedMs / 1000).toFixed(2)}s${generation.targetReached ? ' TARGET' : ''}`
        )
      },
    })
    for (const result of runResults) {
      results.push({ run, seed, result })
      printResult(result)
    }
  }
}

if (args.runCount > 1) printAggregates(results.map(({ result }) => result))
const ppoStudy =
  args.studyPhase == null
    ? null
    : createAsteroidsPPOStudySummary(results, {
        phase: args.studyPhase,
        requestedRuns: args.runCount,
        ...(args.bootstrapSamples == null
          ? {}
          : { bootstrapSamples: args.bootstrapSamples }),
        seed: args.seed,
      })
if (ppoStudy != null) printPPOStudy(ppoStudy)
const policyStudy: AsteroidsPolicyStudySummary | null =
  observationEncodings.length === 2
    ? createAsteroidsPolicyStudySummary(results)
    : null
if (policyStudy != null) printPolicyStudy(policyStudy)

if (args.reportPath != null) {
  const reportPath = resolve(
    process.env.PROJECT_CWD ?? process.env.INIT_CWD ?? process.cwd(),
    args.reportPath
  )
  await mkdir(dirname(reportPath), { recursive: true })
  await writeFile(
    reportPath,
    `${JSON.stringify(
      {
        version: 1,
        generatedAt: new Date().toISOString(),
        gitRevision: readGitRevision(),
        command: [process.execPath, ...process.argv.slice(1)],
        hardware: {
          availableParallelism: availableParallelism(),
          architecture: process.arch,
          platform: process.platform,
          node: process.version,
        },
        task: 'asteroids',
        preset: args.calibrate ? 'calibration' : args.full ? 'full' : 'smoke',
        scoreProfile,
        seed: args.seed,
        runCount: args.runCount,
        algorithms: args.algorithms,
        modes: args.modes,
        observationEncodings,
        controls: {
          ...resolved,
          fixedWork: args.fixedWork,
          learningRate: args.learningRate ?? null,
          valueLossCoefficient: args.valueLossCoefficient ?? null,
          variation: args.variationProfile ?? 'standard',
          ppoEpochs: args.epochs ?? null,
          batchTransitions: args.batchTransitions ?? null,
          minibatchSize: args.minibatchSize ?? null,
          rolloutLength: args.rolloutLength ?? null,
        },
        ppoStudy,
        policyStudy,
        aggregates: createAggregates(results.map(({ result }) => result)),
        results,
      },
      null,
      2
    )}\n`,
    'utf8'
  )
  console.log(`report=${reportPath}`)
}

function validatePPOStudyArgs(): void {
  if (
    args.criticArchitecture === 'separate-fixed-topology' ||
    args.criticArchitecture === 'coevolved-composite'
  ) {
    if (args.algorithms.length !== 1 || args.algorithms[0] !== 'ES-HyperNEAT') {
      throw new Error(
        'The separate and composite critics require --method ES-HyperNEAT'
      )
    }
    if (args.modes.includes('vanilla')) {
      throw new Error(
        'The separate and composite critics require PPO-only modes'
      )
    }
  }
  if (args.studyPhase == null) return
  if (observationEncodings.length !== 1) {
    throw new Error(
      'Asteroids PPO studies require one --observation profile; use a separate --observation compare run for the policy representation study'
    )
  }
  if (args.algorithms.length !== 1 || args.algorithms[0] !== 'NEAT') {
    throw new Error('Asteroids PPO studies require --method NEAT')
  }
  const requiredModes: readonly AsteroidsMode[] = [
    'vanilla',
    'ppo-no-update',
    'ppo-baldwinian',
    'ppo-lamarckian',
  ]
  if (
    args.modes.length !== requiredModes.length ||
    requiredModes.some((mode) => !args.modes.includes(mode))
  ) {
    throw new Error(
      'Asteroids PPO studies require --mode vanilla,ppo-no-update,ppo-baldwinian,ppo-lamarckian'
    )
  }
  if (!args.fixedWork) {
    throw new Error('Asteroids PPO studies require --fixed-work')
  }
  if (args.reportPath == null) {
    throw new Error('Asteroids PPO studies require --report PATH')
  }
  if (scoreProfile.name !== 'development') {
    throw new Error('Asteroids PPO studies require --fitness development')
  }
  if (args.studyPhase === 'confirmation' && args.runCount < 20) {
    throw new Error('Asteroids PPO confirmation requires at least 20 runs')
  }
}

if (args.strict && results.some(({ result }) => result.status === 'failed')) {
  process.exitCode = 1
}

function printMaximumWork(): void {
  const caseCount =
    args.algorithms.length *
    args.modes.length *
    args.runCount *
    observationEncodings.length
  const generationCount = resolved.iterations + 1
  const populationEvaluations =
    caseCount * generationCount * resolved.populationSize
  const populationGames =
    args.algorithms.reduce(
      (algorithmTotal, algorithm) =>
        algorithmTotal +
        args.modes.reduce(
          (modeTotal, mode) =>
            modeTotal +
            (mode === 'vanilla' ? 1 : isIndirectAlgorithm(algorithm) ? 4 : 3),
          0
        ),
      0
    ) *
    args.runCount *
    observationEncodings.length *
    generationCount *
    resolved.populationSize *
    resolved.episodes
  const validationGames =
    caseCount * generationCount * resolved.validationEpisodes
  const testGames = caseCount * resolved.testEpisodes
  const maximumDecisions =
    (populationGames + validationGames + testGames) * resolved.maxEpisodeSteps
  console.log(
    `  worst-case<=${populationEvaluations} population-evaluations ${populationGames + validationGames + testGames} games ${maximumDecisions} agent-decisions (natural game-over usually reduces this)`
  )
}

function isIndirectAlgorithm(algorithm: string): boolean {
  return (
    algorithm === 'HyperNEAT' ||
    algorithm === 'ES-HyperNEAT' ||
    algorithm === 'DES-HyperNEAT'
  )
}

function printResult(result: AsteroidsOracleResult): void {
  const label =
    `${result.algorithm}/${result.mode}/${result.inputEncoding}`.padEnd(62)
  if (result.status === 'failed') {
    console.log(`  ${label} FAILED ${result.error}`)
    return
  }
  const solved =
    result.firstTargetGeneration == null
      ? 'achievement-not-reached'
      : `training-achievement-gen=${result.firstTargetGeneration}`
  const learning =
    result.ppoLearningBudget == null
      ? ''
      : ` ppo=${result.ppoLearningBudget.updatesEnabled ? 'updates' : 'no-update-control'}<=${result.ppoLearningBudget.maximumBatchesPerLifetime} batches×${result.ppoLearningBudget.epochsPerBatch} epochs`
  const work = result.learningWork
  const measuredWork =
    result.ppoLearningBudget == null
      ? ''
      : ` work=${work.learnerUpdates} updates/${work.learnerSamples} samples/${work.updatedParameters} moved zero-gradient=${work.zeroGradientUpdates} zero-displacement=${work.zeroDisplacementUpdates}`
  const learningScores =
    result.selectionPreLearningRawReturn == null ||
    result.selectionAdaptationRawReturn == null
      ? ''
      : ` phases=${result.selectionPreLearningRawReturn.toFixed(1)} pre/${result.selectionAdaptationRawReturn.toFixed(1)} online${result.selectionFixedTopologyRawReturn == null ? '' : `/${result.selectionFixedTopologyRawReturn.toFixed(1)} fixed`}/${result.selectionRawReturn.toFixed(1)} frozen`
  const redevelopment =
    result.redevelopment == null
      ? ''
      : ` redevelopment=delta:${result.redevelopment.rawReturnDelta.toFixed(1)} retention:${result.redevelopment.retentionRatio == null ? 'n/a' : result.redevelopment.retentionRatio.toFixed(3)} policy-kl:${result.redevelopment.policyKLMean.toFixed(6)} topology:${result.redevelopment.topologyChanged ? 'changed' : 'stable'}${result.redevelopment.disconnected ? '/disconnected' : ''}`
  const ppoDiagnostics =
    result.ppoLearningBudget == null
      ? ''
      : ` loss=${work.ppoMeanTotalLoss.toFixed(4)} policy=${work.ppoMeanPolicyLoss.toFixed(4)} value=${work.ppoMeanValueLoss.toFixed(4)} kl=${work.ppoMeanApproximateKL.toFixed(5)} clip=${work.ppoMeanClipFraction.toFixed(3)} adam-step=${work.ppoFirstOptimizerUpdateStep}->${work.ppoLastOptimizerUpdateStep} kl-stops=${work.ppoTargetKLEarlyStops}`
  const actorHealth = result.actorRepresentationHealth
  const actorHealthSummary =
    actorHealth == null
      ? ''
      : ` actor-health=${actorHealth.viable ? 'viable' : actorHealth.reasonCodes.join('+')} links=${actorHealth.expressedLinkCount} parameters=${actorHealth.trainableParameterCount} probes=${actorHealth.probeCount} actions=${actorHealth.distinctGreedyActions} response=${actorHealth.maximumProbabilitySpan.toExponential(2)}`
  const componentOptimization = work.actorCriticOptimization
  const componentOptimizationSummary =
    componentOptimization == null
      ? ''
      : ` component-movement=actor:${componentOptimization.actor.changedParameterCount}/${componentOptimization.actor.parameterCount}@${componentOptimization.actor.parameterDisplacementL2.toExponential(2)} critic:${componentOptimization.critic.changedParameterCount}/${componentOptimization.critic.parameterCount}@${componentOptimization.critic.parameterDisplacementL2.toExponential(2)}`
  const species = result.speciesStability
  const attribution = result.selectionAttribution
  const attributionSummary = ` shots=${attribution.playerProjectilesFired} hits=${attribution.attributedTargetHits} wasted=${attribution.wastedPlayerProjectiles} unresolved=${attribution.unresolvedPlayerProjectiles} unattributed-reward=${attribution.unattributedPositiveReward.toFixed(1)}`
  console.log(
    `  ${label} training=${result.selectionRawReturn.toFixed(1)} validation=${result.validationSelection.rawReturn.toFixed(1)}(gen=${result.validationSelection.generation}) held-out=${result.inheritedTestRawReturn.toFixed(1)} controls=${result.testControls.noopRawReturn.toFixed(1)}/${result.testControls.randomRawReturn.toFixed(1)} ${solved}${learning}${learningScores}${redevelopment}${measuredWork}${ppoDiagnostics}${actorHealthSummary}${componentOptimizationSummary}${attributionSummary} species=${species.initialActiveSpecies}->${species.finalActiveSpecies} effective>=${species.minimumEffectiveSpecies.toFixed(2)} largest<=${(100 * species.maximumLargestSpeciesShare).toFixed(1)}% worker-util=${(100 * result.performance.approximateUtilization).toFixed(1)}% evaluations=${result.evaluatedGenerations} elapsed=${(result.elapsedMs / 1000).toFixed(2)}s`
  )
  if (result.achievementConfirmed) {
    console.log('    ACHIEVEMENT CONFIRMED on validation and held-out games')
  }
  if (result.workloadCalibration != null) {
    console.log(
      `    workload calibration candidates=${result.workloadCalibration.candidates} reference-games=${result.workloadCalibration.referenceEpisodes}`
    )
    for (const point of result.workloadCalibration.points) {
      console.log(
        `      games=${point.episodes.toString().padStart(2)} rank=${point.spearmanRankCorrelation.toFixed(3)} top-${point.topCount}=${point.topOverlap.toFixed(3)} champion=${point.championAgreement ? 'same' : 'different'} mean-se=${point.meanScoreStandardError.toFixed(1)}`
      )
    }
  }
}

interface AsteroidsAggregate {
  algorithm: string
  mode: string
  inputEncoding: AsteroidsPolicyEncoding
  completed: number
  failed: number
  meanValidationRawReturn: number | null
  medianValidationRawReturn: number | null
  meanHeldOutRawReturn: number | null
  medianHeldOutRawReturn: number | null
  meanRandomControlRawReturn: number | null
  meanEvolvedMinusGenerationZeroValidation: number | null
  meanHeldOutMinusRandom: number | null
  meanFrozenLearningDelta: number | null
  meanElapsedMs: number | null
}

function createAggregates(
  input: readonly AsteroidsOracleResult[]
): AsteroidsAggregate[] {
  const keys = new Set(
    input.map(
      (result) =>
        `${result.algorithm}\u0000${result.mode}\u0000${result.inputEncoding}`
    )
  )
  const aggregates: AsteroidsAggregate[] = []
  for (const key of keys) {
    const [algorithm, mode, inputEncoding] = key.split('\u0000')
    if (
      algorithm == null ||
      mode == null ||
      inputEncoding == null ||
      !isAsteroidsPolicyEncoding(inputEncoding)
    ) {
      continue
    }
    const matching = input.filter(
      (result) =>
        result.algorithm === algorithm &&
        result.mode === mode &&
        result.inputEncoding === inputEncoding
    )
    const completed = matching.filter(
      (result): result is AsteroidsOracleCompletedResult =>
        result.status === 'completed'
    )
    aggregates.push({
      algorithm,
      mode,
      inputEncoding,
      completed: completed.length,
      failed: matching.length - completed.length,
      meanValidationRawReturn: meanOrNull(
        completed.map((result) => result.validationSelection.rawReturn)
      ),
      medianValidationRawReturn: medianOrNull(
        completed.map((result) => result.validationSelection.rawReturn)
      ),
      meanHeldOutRawReturn: meanOrNull(
        completed.map((result) => result.inheritedTestRawReturn)
      ),
      medianHeldOutRawReturn: medianOrNull(
        completed.map((result) => result.inheritedTestRawReturn)
      ),
      meanRandomControlRawReturn: meanOrNull(
        completed.map((result) => result.testControls.randomRawReturn)
      ),
      meanEvolvedMinusGenerationZeroValidation: meanOrNull(
        completed.flatMap((result) => {
          const initial = result.validationSelection.candidates.find(
            (candidate) => candidate.generation === 0
          )
          return initial == null
            ? []
            : [
                result.validationSelection.rawReturn -
                  initial.validationRawReturn,
              ]
        })
      ),
      meanHeldOutMinusRandom: meanOrNull(
        completed.map(
          (result) =>
            result.inheritedTestRawReturn - result.testControls.randomRawReturn
        )
      ),
      meanFrozenLearningDelta: meanOrNull(
        completed.flatMap((result) =>
          result.selectionPreLearningRawReturn == null
            ? []
            : [result.selectionRawReturn - result.selectionPreLearningRawReturn]
        )
      ),
      meanElapsedMs: meanOrNull(completed.map((result) => result.elapsedMs)),
    })
  }
  return aggregates
}

function printAggregates(input: readonly AsteroidsOracleResult[]): void {
  console.log('Asteroids repeated-run summary')
  for (const aggregate of createAggregates(input)) {
    console.log(
      `  ${`${aggregate.algorithm}/${aggregate.mode}/${aggregate.inputEncoding}`.padEnd(62)} completed=${aggregate.completed} failed=${aggregate.failed} validation=${formatNumber(aggregate.meanValidationRawReturn)}/${formatNumber(aggregate.medianValidationRawReturn)} mean/median held-out=${formatNumber(aggregate.meanHeldOutRawReturn)}/${formatNumber(aggregate.medianHeldOutRawReturn)} frozen-learning-delta=${formatSignedNumber(aggregate.meanFrozenLearningDelta)} evolved-delta=${formatSignedNumber(aggregate.meanEvolvedMinusGenerationZeroValidation)} random=${formatNumber(aggregate.meanRandomControlRawReturn)} heldout-vs-random=${formatSignedNumber(aggregate.meanHeldOutMinusRandom)} elapsed=${formatSeconds(aggregate.meanElapsedMs)}`
    )
  }
}

function printPPOStudy(summary: AsteroidsPPOStudySummary): void {
  console.log(
    `Asteroids PPO ${summary.phase} study recommendation=${summary.recommendation}`
  )
  for (const effect of summary.pairedEffects) {
    const [lower, upper] = effect.validationAUCDifference95
    console.log(
      `  ppo-lamarckian-vs-${effect.control} pairs=${effect.completedPairs} work-matched=${effect.configuredWorkMatchedPairs} validation-auc=${formatSignedNumber(effect.meanValidationAUCDifference)} ci95=[${lower.toFixed(1)},${upper.toFixed(1)}] relative-median=${(100 * effect.medianValidationAUCRelativeDifference).toFixed(1)}% held-out=${formatSignedNumber(effect.meanHeldOutRawReturnDifference)}`
    )
  }
  for (const reason of summary.reasons) console.log(`  ${reason}`)
}

function printPolicyStudy(summary: AsteroidsPolicyStudySummary): void {
  console.log(
    `Asteroids policy representation study (${summary.interpretation}; treatment-minus-control)`
  )
  for (const effect of summary.effects) {
    console.log(
      `  ${effect.algorithm}/${effect.mode} ${summary.treatment}-vs-${summary.control} pairs=${effect.completedPairs} work-matched=${effect.configuredWorkMatchedPairs} validation=${formatSignedNumber(effect.meanValidationRawReturnDifference)} held-out=${formatSignedNumber(effect.meanHeldOutRawReturnDifference)} hit-rate=${formatSignedRatio(effect.meanHitRateDifference)}`
    )
  }
}

function isAsteroidsPolicyEncoding(
  value: string
): value is AsteroidsPolicyEncoding {
  return (
    value === ASTEROIDS_LEGACY_POLICY_ENCODING ||
    value === ASTEROIDS_COMPLETE_POLICY_ENCODING
  )
}

function meanOrNull(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function medianOrNull(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const right = sorted[middle]
  if (right == null) return null
  if (sorted.length % 2 !== 0) return right
  const left = sorted[middle - 1]
  return left == null ? right : (left + right) / 2
}

function formatNumber(value: number | null): string {
  return value == null ? 'n/a' : value.toFixed(1)
}

function formatSignedNumber(value: number | null): string {
  if (value == null) return 'n/a'
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}`
}

function formatSeconds(value: number | null): string {
  return value == null ? 'n/a' : `${(value / 1000).toFixed(2)}s`
}

function formatSignedRatio(value: number | null): string {
  if (value == null) return 'n/a'
  return `${value >= 0 ? '+' : ''}${(100 * value).toFixed(1)}pp`
}

function readGitRevision(): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}
