import {
  ASTEROIDS_COMPLETE_POLICY_ENCODING,
  ASTEROIDS_LEGACY_POLICY_ENCODING,
} from './AsteroidsPolicyObservation.js'
import type {
  AsteroidsOracleCompletedResult,
  AsteroidsOracleResult,
} from './asteroidsOracle.js'

export interface AsteroidsPolicyStudyRun {
  run: number
  seed: string
  result: AsteroidsOracleResult
}

export interface AsteroidsPolicyStudyEffect {
  algorithm: string
  mode: string
  completedPairs: number
  configuredWorkMatchedPairs: number
  meanValidationRawReturnDifference: number
  meanHeldOutRawReturnDifference: number
  meanHitRateDifference: number | null
}

export interface AsteroidsPolicyStudySummary {
  version: 1
  control: typeof ASTEROIDS_LEGACY_POLICY_ENCODING
  treatment: typeof ASTEROIDS_COMPLETE_POLICY_ENCODING
  effects: AsteroidsPolicyStudyEffect[]
  interpretation: 'descriptive-only'
}

/** Pair v5 and v4 results by algorithm, mode, run, and common game seed. */
export function createAsteroidsPolicyStudySummary(
  runs: readonly AsteroidsPolicyStudyRun[]
): AsteroidsPolicyStudySummary {
  const completed = runs.flatMap(({ run, seed, result }) =>
    result.status === 'completed' ? [{ run, seed, result }] : []
  )
  const keys = new Set(
    completed.map(({ result }) => `${result.algorithm}\u0000${result.mode}`)
  )
  const effects: AsteroidsPolicyStudyEffect[] = []
  for (const key of keys) {
    const [algorithm, mode] = key.split('\u0000')
    if (algorithm == null || mode == null) continue
    const matching = completed.filter(
      ({ result }) => result.algorithm === algorithm && result.mode === mode
    )
    const legacy = new Map(
      matching
        .filter(
          ({ result }) =>
            result.inputEncoding === ASTEROIDS_LEGACY_POLICY_ENCODING
        )
        .map((run) => [runIdentity(run), run.result] as const)
    )
    const pairs = matching.flatMap((complete) => {
      if (
        complete.result.inputEncoding !== ASTEROIDS_COMPLETE_POLICY_ENCODING
      ) {
        return []
      }
      const control = legacy.get(runIdentity(complete))
      return control == null
        ? []
        : [{ complete: complete.result, legacy: control }]
    })
    if (pairs.length === 0) continue
    effects.push({
      algorithm,
      mode,
      completedPairs: pairs.length,
      configuredWorkMatchedPairs: pairs.filter(({ complete, legacy }) =>
        configuredWorkMatches(complete, legacy)
      ).length,
      meanValidationRawReturnDifference: mean(
        pairs.map(
          ({ complete, legacy }) =>
            complete.validationSelection.rawReturn -
            legacy.validationSelection.rawReturn
        )
      ),
      meanHeldOutRawReturnDifference: mean(
        pairs.map(
          ({ complete, legacy }) =>
            complete.inheritedTestRawReturn - legacy.inheritedTestRawReturn
        )
      ),
      meanHitRateDifference: meanOrNull(
        pairs.flatMap(({ complete, legacy }) => {
          const completeRate = hitRate(complete)
          const legacyRate = hitRate(legacy)
          return completeRate == null || legacyRate == null
            ? []
            : [completeRate - legacyRate]
        })
      ),
    })
  }
  return {
    version: 1,
    control: ASTEROIDS_LEGACY_POLICY_ENCODING,
    treatment: ASTEROIDS_COMPLETE_POLICY_ENCODING,
    effects,
    interpretation: 'descriptive-only',
  }
}

function configuredWorkMatches(
  left: AsteroidsOracleCompletedResult,
  right: AsteroidsOracleCompletedResult
): boolean {
  return (
    left.populationSize === right.populationSize &&
    left.initialMutations === right.initialMutations &&
    left.trainingEpisodes === right.trainingEpisodes &&
    left.validationEpisodes === right.validationEpisodes &&
    left.testEpisodes === right.testEpisodes &&
    left.maxEpisodeSteps === right.maxEpisodeSteps &&
    left.generations.length === right.generations.length &&
    JSON.stringify(left.ppoLearningBudget ?? null) ===
      JSON.stringify(right.ppoLearningBudget ?? null)
  )
}

function hitRate(result: AsteroidsOracleCompletedResult): number | null {
  const fired = result.selectionAttribution.playerProjectilesFired
  return fired === 0
    ? null
    : result.selectionAttribution.attributedTargetHits / fired
}

function runIdentity(run: Pick<AsteroidsPolicyStudyRun, 'run' | 'seed'>) {
  return `${run.run}:${run.seed}`
}

function meanOrNull(values: readonly number[]): number | null {
  return values.length === 0 ? null : mean(values)
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}
