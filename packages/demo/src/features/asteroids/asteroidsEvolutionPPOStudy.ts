import { createRNG } from '@neat-evolution/utils'
import type { DemoAlgorithm } from '../harness/demoMatrix.js'
import type {
  AsteroidsMode,
  AsteroidsOracleCompletedResult,
  AsteroidsOracleResult,
} from './asteroidsOracle.js'
import { computeValidationAUC } from './asteroidsPPOStudy.js'

export const ASTEROIDS_EVOLUTION_PPO_STUDY_VERSION = 1 as const
export const ASTEROIDS_EVOLUTION_PPO_ALGORITHMS = [
  'NEAT',
  'HyperNEAT',
  'ES-HyperNEAT',
  'DES-HyperNEAT',
] as const satisfies readonly DemoAlgorithm[]

export type AsteroidsEvolutionPPOSampler =
  | 'not-applicable'
  | 'uniform'
  | 'importance-corrected'

export interface AsteroidsEvolutionPPOStudyRun {
  run: number
  seed: string
  sampler: AsteroidsEvolutionPPOSampler
  result: AsteroidsOracleResult
}

export interface AsteroidsEvolutionPPOArmSummary {
  algorithm: DemoAlgorithm
  mode: AsteroidsMode
  sampler: AsteroidsEvolutionPPOSampler
  completed: number
  failed: number
  meanValidationAUC: number | null
  meanHeldOutRawReturn: number | null
  meanPreLearningRawReturn: number | null
  meanFixedTopologyRawReturn: number | null
  meanRedevelopedRawReturn: number | null
  meanRedevelopmentDelta: number | null
  topologyChangedShare: number | null
  disconnectedShare: number | null
  meanEnvironmentDecisions: number | null
  meanLearnerSamples: number | null
  meanLearnerUpdates: number | null
  meanImportanceESS: number | null
  maximumImportanceWeight: number | null
}

export interface AsteroidsEvolutionPPOPairedEffect {
  algorithm: DemoAlgorithm
  sampler: Exclude<AsteroidsEvolutionPPOSampler, 'not-applicable'>
  control: 'ppo-no-update' | 'ppo-baldwinian'
  completedPairs: number
  configuredWorkMatchedPairs: number
  environmentWorkValidPairs: number
  meanValidationAUCDifference: number
  validationAUCDifference95: readonly [number, number]
  meanHeldOutRawReturnDifference: number
  heldOutRawReturnDifference95: readonly [number, number]
  meanRedevelopedMinusFixedDifference: number | null
}

export interface AsteroidsEvolutionPPOStudySummary {
  version: typeof ASTEROIDS_EVOLUTION_PPO_STUDY_VERSION
  phase: 'development' | 'confirmation'
  requestedRuns: number
  bootstrapSamples: number
  lifecycle: {
    numericRefresh: 'optimizer-update'
    fullTopologyRedevelopment: 'evaluation-finalization'
    ppoPeriodicRedevelopment: 'unsupported-rollout-invalidating'
  }
  arms: AsteroidsEvolutionPPOArmSummary[]
  pairedEffects: AsteroidsEvolutionPPOPairedEffect[]
  failures: number
  workViolations: string[]
  recommendation:
    | 'development-only'
    | 'insufficient-evidence'
    | 'ready-for-analysis'
    | 'invalid-study'
  reasons: string[]
}

export function createAsteroidsEvolutionPPOStudySummary(
  runs: readonly AsteroidsEvolutionPPOStudyRun[],
  options: {
    phase: 'development' | 'confirmation'
    requestedRuns: number
    seed: string
    bootstrapSamples?: number
  }
): AsteroidsEvolutionPPOStudySummary {
  const bootstrapSamples = options.bootstrapSamples ?? 2_000
  if (!Number.isSafeInteger(bootstrapSamples) || bootstrapSamples <= 0) {
    throw new Error('Evolutionary PPO bootstrap samples must be positive')
  }
  const arms = summarizeArms(runs)
  const pairedEffects = createPairedEffects(
    runs,
    bootstrapSamples,
    options.seed
  )
  const failures = runs.filter(
    ({ result }) => result.status === 'failed'
  ).length
  const workViolations = pairedEffects.flatMap((effect) => {
    const violations: string[] = []
    if (effect.configuredWorkMatchedPairs !== effect.completedPairs) {
      violations.push(
        `${effect.algorithm}/${effect.sampler}/${effect.control}:configured-work`
      )
    }
    if (effect.environmentWorkValidPairs !== effect.completedPairs) {
      violations.push(
        `${effect.algorithm}/${effect.sampler}/${effect.control}:environment-work`
      )
    }
    return violations
  })
  const decision = decideStudy(options, runs, failures, workViolations)
  return {
    version: ASTEROIDS_EVOLUTION_PPO_STUDY_VERSION,
    phase: options.phase,
    requestedRuns: options.requestedRuns,
    bootstrapSamples,
    lifecycle: {
      numericRefresh: 'optimizer-update',
      fullTopologyRedevelopment: 'evaluation-finalization',
      ppoPeriodicRedevelopment: 'unsupported-rollout-invalidating',
    },
    arms,
    pairedEffects,
    failures,
    workViolations,
    ...decision,
  }
}

function summarizeArms(
  runs: readonly AsteroidsEvolutionPPOStudyRun[]
): AsteroidsEvolutionPPOArmSummary[] {
  const keys = new Set(
    runs.map(
      ({ sampler, result }) =>
        `${result.algorithm}\u0000${result.mode}\u0000${sampler}`
    )
  )
  return Array.from(keys, (key) => {
    const [algorithm, mode, sampler] = key.split('\u0000') as [
      DemoAlgorithm,
      AsteroidsMode,
      AsteroidsEvolutionPPOSampler,
    ]
    const matching = runs.filter(
      (run) =>
        run.result.algorithm === algorithm &&
        run.result.mode === mode &&
        run.sampler === sampler
    )
    const completed = matching.flatMap(({ result }) =>
      result.status === 'completed' ? [result] : []
    )
    const redevelopment = completed.flatMap((result) =>
      result.redevelopment == null ? [] : [result.redevelopment]
    )
    return {
      algorithm,
      mode,
      sampler,
      completed: completed.length,
      failed: matching.length - completed.length,
      meanValidationAUC: meanOrNull(
        completed.map((result) => computeValidationAUC(result).normalized)
      ),
      meanHeldOutRawReturn: meanOrNull(
        completed.map((result) => result.inheritedTestRawReturn)
      ),
      meanPreLearningRawReturn: meanOrNull(
        completed.flatMap((result) =>
          result.selectionPreLearningRawReturn == null
            ? []
            : [result.selectionPreLearningRawReturn]
        )
      ),
      meanFixedTopologyRawReturn: meanOrNull(
        completed.flatMap((result) =>
          result.selectionFixedTopologyRawReturn == null
            ? []
            : [result.selectionFixedTopologyRawReturn]
        )
      ),
      meanRedevelopedRawReturn: meanOrNull(
        redevelopment.map(({ redevelopedRawReturn }) => redevelopedRawReturn)
      ),
      meanRedevelopmentDelta: meanOrNull(
        redevelopment.map(({ rawReturnDelta }) => rawReturnDelta)
      ),
      topologyChangedShare: shareOrNull(
        redevelopment.map(({ topologyChanged }) => topologyChanged)
      ),
      disconnectedShare: shareOrNull(
        redevelopment.map(({ disconnected }) => disconnected)
      ),
      meanEnvironmentDecisions: meanOrNull(
        completed.map(totalEnvironmentDecisions)
      ),
      meanLearnerSamples: meanOrNull(
        completed.map(({ learningWork }) => learningWork.learnerSamples)
      ),
      meanLearnerUpdates: meanOrNull(
        completed.map(({ learningWork }) => learningWork.learnerUpdates)
      ),
      meanImportanceESS: meanOrNull(
        completed.flatMap(({ learningWork }) =>
          (learningWork.ppoImportanceSamplingEpochs ?? 0) === 0
            ? []
            : [learningWork.ppoImportanceMeanESS ?? 0]
        )
      ),
      maximumImportanceWeight: maximumOrNull(
        completed.flatMap(({ learningWork }) =>
          (learningWork.ppoImportanceSamplingEpochs ?? 0) === 0
            ? []
            : [learningWork.ppoImportanceMaximumWeight ?? 0]
        )
      ),
    }
  })
}

function createPairedEffects(
  runs: readonly AsteroidsEvolutionPPOStudyRun[],
  bootstrapSamples: number,
  seed: string
): AsteroidsEvolutionPPOPairedEffect[] {
  const effects: AsteroidsEvolutionPPOPairedEffect[] = []
  for (const algorithm of ASTEROIDS_EVOLUTION_PPO_ALGORITHMS) {
    for (const sampler of ['uniform', 'importance-corrected'] as const) {
      for (const controlMode of ['ppo-no-update', 'ppo-baldwinian'] as const) {
        const pairs = pairRuns(runs, algorithm, sampler, controlMode)
        if (pairs.length === 0) continue
        const validationDifferences = pairs.map(
          ({ learned, control }) =>
            computeValidationAUC(learned).normalized -
            computeValidationAUC(control).normalized
        )
        const heldOutDifferences = pairs.map(
          ({ learned, control }) =>
            learned.inheritedTestRawReturn - control.inheritedTestRawReturn
        )
        effects.push({
          algorithm,
          sampler,
          control: controlMode,
          completedPairs: pairs.length,
          configuredWorkMatchedPairs: pairs.filter(({ learned, control }) =>
            configuredWorkMatches(learned, control)
          ).length,
          environmentWorkValidPairs: pairs.filter(
            ({ learned, control }) =>
              environmentWorkIsValid(learned) && environmentWorkIsValid(control)
          ).length,
          meanValidationAUCDifference: mean(validationDifferences),
          validationAUCDifference95: bootstrapMeanInterval(
            validationDifferences,
            bootstrapSamples,
            `${seed}:${algorithm}:${sampler}:${controlMode}:validation`
          ),
          meanHeldOutRawReturnDifference: mean(heldOutDifferences),
          heldOutRawReturnDifference95: bootstrapMeanInterval(
            heldOutDifferences,
            bootstrapSamples,
            `${seed}:${algorithm}:${sampler}:${controlMode}:held-out`
          ),
          meanRedevelopedMinusFixedDifference: meanOrNull(
            pairs.flatMap(({ learned, control }) => {
              if (
                learned.redevelopment == null ||
                control.redevelopment == null
              ) {
                return []
              }
              return [
                learned.redevelopment.rawReturnDelta -
                  control.redevelopment.rawReturnDelta,
              ]
            })
          ),
        })
      }
    }
  }
  return effects
}

function pairRuns(
  runs: readonly AsteroidsEvolutionPPOStudyRun[],
  algorithm: DemoAlgorithm,
  sampler: Exclude<AsteroidsEvolutionPPOSampler, 'not-applicable'>,
  controlMode: 'ppo-no-update' | 'ppo-baldwinian'
): Array<{
  learned: AsteroidsOracleCompletedResult
  control: AsteroidsOracleCompletedResult
}> {
  const controls = new Map<string, AsteroidsOracleCompletedResult>()
  for (const run of runs) {
    if (
      run.result.status !== 'completed' ||
      run.result.algorithm !== algorithm ||
      run.result.mode !== controlMode ||
      (controlMode === 'ppo-baldwinian' && run.sampler !== sampler) ||
      (controlMode === 'ppo-no-update' && run.sampler !== 'uniform')
    ) {
      continue
    }
    controls.set(runIdentity(run), run.result)
  }
  const pairs = []
  for (const run of runs) {
    if (
      run.result.status !== 'completed' ||
      run.result.algorithm !== algorithm ||
      run.result.mode !== 'ppo-lamarckian' ||
      run.sampler !== sampler
    ) {
      continue
    }
    const control = controls.get(runIdentity(run))
    if (control != null) pairs.push({ learned: run.result, control })
  }
  return pairs
}

function configuredWorkMatches(
  left: AsteroidsOracleCompletedResult,
  right: AsteroidsOracleCompletedResult
): boolean {
  const leftBudget = left.ppoLearningBudget
  const rightBudget = right.ppoLearningBudget
  if (leftBudget == null || rightBudget == null) return false
  return (
    left.inputEncoding === right.inputEncoding &&
    left.populationSize === right.populationSize &&
    left.trainingEpisodes === right.trainingEpisodes &&
    left.validationEpisodes === right.validationEpisodes &&
    left.testEpisodes === right.testEpisodes &&
    left.maxEpisodeSteps === right.maxEpisodeSteps &&
    left.variation === right.variation &&
    left.ppoValueLossCoefficient === right.ppoValueLossCoefficient &&
    leftBudget.epochsPerBatch === rightBudget.epochsPerBatch &&
    leftBudget.batchTransitions === rightBudget.batchTransitions &&
    leftBudget.minibatchSize === rightBudget.minibatchSize &&
    leftBudget.rolloutLength === rightBudget.rolloutLength &&
    leftBudget.maximumTransitionsPerLifetime ===
      rightBudget.maximumTransitionsPerLifetime &&
    leftBudget.maximumOptimizerUpdatesPerLifetime ===
      rightBudget.maximumOptimizerUpdatesPerLifetime
  )
}

function environmentWorkIsValid(
  result: AsteroidsOracleCompletedResult
): boolean {
  return result.generations.every((generation) => {
    const work = generation.environmentWork
    return (
      work.preLearningDecisions > 0 &&
      work.adaptationDecisions > 0 &&
      work.frozenScoringDecisions > 0 &&
      work.totalDecisions ===
        work.preLearningDecisions +
          work.adaptationDecisions +
          work.fixedTopologyScoringDecisions +
          work.frozenScoringDecisions
    )
  })
}

function decideStudy(
  options: { phase: 'development' | 'confirmation'; requestedRuns: number },
  runs: readonly AsteroidsEvolutionPPOStudyRun[],
  failures: number,
  workViolations: readonly string[]
): Pick<AsteroidsEvolutionPPOStudySummary, 'recommendation' | 'reasons'> {
  if (failures > 0 || workViolations.length > 0) {
    return {
      recommendation: 'invalid-study',
      reasons: [
        ...(failures === 0 ? [] : [`${failures} study arms failed.`]),
        ...(workViolations.length === 0
          ? []
          : [`${workViolations.length} paired work checks failed.`]),
      ],
    }
  }
  if (options.phase === 'development') {
    return {
      recommendation: 'development-only',
      reasons: [
        'Development runs may select configuration but cannot claim efficacy.',
      ],
    }
  }
  if (options.requestedRuns < 20) {
    return {
      recommendation: 'insufficient-evidence',
      reasons: ['Confirmation requires at least 20 preregistered paired runs.'],
    }
  }
  const completedPerArm = new Map<string, number>()
  for (const run of runs) {
    if (run.result.status !== 'completed') continue
    const key = `${run.result.algorithm}:${run.result.mode}:${run.sampler}`
    completedPerArm.set(key, (completedPerArm.get(key) ?? 0) + 1)
  }
  const requiredArmKeys = ASTEROIDS_EVOLUTION_PPO_ALGORITHMS.flatMap(
    (algorithm) => [
      `${algorithm}:vanilla:not-applicable`,
      `${algorithm}:ppo-no-update:uniform`,
      `${algorithm}:ppo-baldwinian:uniform`,
      `${algorithm}:ppo-baldwinian:importance-corrected`,
      `${algorithm}:ppo-lamarckian:uniform`,
      `${algorithm}:ppo-lamarckian:importance-corrected`,
    ]
  )
  if (
    requiredArmKeys.some(
      (key) => (completedPerArm.get(key) ?? 0) < options.requestedRuns
    )
  ) {
    return {
      recommendation: 'insufficient-evidence',
      reasons: ['Confirmation is missing complete preregistered arm results.'],
    }
  }
  return {
    recommendation: 'ready-for-analysis',
    reasons: [
      'The complete work-matched confirmation may be analyzed; no direction is inferred by the harness.',
    ],
  }
}

function totalEnvironmentDecisions(
  result: AsteroidsOracleCompletedResult
): number {
  return result.generations.reduce(
    (sum, generation) => sum + generation.environmentWork.totalDecisions,
    0
  )
}

function runIdentity(
  run: Pick<AsteroidsEvolutionPPOStudyRun, 'run' | 'seed'>
): string {
  return `${run.run}:${run.seed}`
}

function meanOrNull(values: readonly number[]): number | null {
  return values.length === 0 ? null : mean(values)
}

function maximumOrNull(values: readonly number[]): number | null {
  return values.length === 0 ? null : Math.max(...values)
}

function shareOrNull(values: readonly boolean[]): number | null {
  return values.length === 0
    ? null
    : values.filter(Boolean).length / values.length
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function bootstrapMeanInterval(
  values: readonly number[],
  samples: number,
  seed: string
): readonly [number, number] {
  if (values.length === 0) return [0, 0]
  const rng = createRNG(seed)
  const means = new Float64Array(samples)
  for (let sample = 0; sample < samples; sample++) {
    let sum = 0
    for (let index = 0; index < values.length; index++) {
      sum += values[rng.genIntRange(0, values.length)] as number
    }
    means[sample] = sum / values.length
  }
  means.sort()
  return [quantile(means, 0.025), quantile(means, 0.975)]
}

function quantile(values: Float64Array, probability: number): number {
  const position = (values.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const left = values[lower] as number
  const right = values[upper] as number
  return left + (right - left) * (position - lower)
}
