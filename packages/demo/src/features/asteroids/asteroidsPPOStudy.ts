import { createRNG } from '@neat-evolution/utils'
import type {
  AsteroidsMode,
  AsteroidsOracleCompletedResult,
  AsteroidsOracleResult,
} from './asteroidsOracle.js'

export type AsteroidsPPOStudyPhase = 'development' | 'confirmation'

export interface AsteroidsPPOStudyRun {
  run: number
  seed: string
  result: AsteroidsOracleResult
}

export interface AsteroidsPPOArmSummary {
  mode: AsteroidsMode
  completed: number
  failed: number
  meanValidationAUC: number | null
  medianValidationAUC: number | null
  meanHeldOutRawReturn: number | null
  meanFrozenLearningDelta: number | null
  meanEvolutionDecisions: number | null
}

export interface AsteroidsPPOPairedEffect {
  control: Exclude<AsteroidsMode, 'ppo-lamarckian'>
  completedPairs: number
  configuredWorkMatchedPairs: number
  meanValidationAUCDifference: number
  medianValidationAUCRelativeDifference: number
  validationAUCDifference95: readonly [number, number]
  meanHeldOutRawReturnDifference: number
  meanFrozenLearningDeltaDifference: number | null
}

export type AsteroidsPPOStudyRecommendation =
  | 'development-only'
  | 'insufficient-evidence'
  | 'go'
  | 'narrow-go'
  | 'no-go'

export interface AsteroidsPPOStudySummary {
  version: 1
  phase: AsteroidsPPOStudyPhase
  requestedRuns: number
  bootstrapSamples: number
  arms: AsteroidsPPOArmSummary[]
  pairedEffects: AsteroidsPPOPairedEffect[]
  recommendation: AsteroidsPPOStudyRecommendation
  reasons: string[]
}

interface ValidationAUC {
  normalized: number
  decisions: number
}

const CONTROL_MODES = [
  'vanilla',
  'ppo-no-update',
  'ppo-baldwinian',
] as const satisfies readonly Exclude<AsteroidsMode, 'ppo-lamarckian'>[]

const CONFIRMATION_MINIMUM_RUNS = 20
const MINIMUM_RELATIVE_AUC_IMPROVEMENT = 0.1

export function createAsteroidsPPOStudySummary(
  runs: readonly AsteroidsPPOStudyRun[],
  options: {
    phase: AsteroidsPPOStudyPhase
    requestedRuns: number
    bootstrapSamples?: number
    seed: string
  }
): AsteroidsPPOStudySummary {
  const bootstrapSamples = options.bootstrapSamples ?? 2_000
  if (!Number.isSafeInteger(bootstrapSamples) || bootstrapSamples <= 0) {
    throw new Error('Asteroids PPO bootstrap samples must be positive')
  }
  const directRuns = runs.filter(({ result }) => result.algorithm === 'NEAT')
  const arms = summarizeArms(directRuns)
  const pairedEffects = CONTROL_MODES.flatMap((control) => {
    const effect = summarizePairedEffect(
      directRuns,
      control,
      bootstrapSamples,
      `${options.seed}:${control}`
    )
    return effect == null ? [] : [effect]
  })
  const decision = decideStudy(
    options.phase,
    options.requestedRuns,
    arms,
    pairedEffects
  )
  return {
    version: 1,
    phase: options.phase,
    requestedRuns: options.requestedRuns,
    bootstrapSamples,
    arms,
    pairedEffects,
    ...decision,
  }
}

export function computeValidationAUC(
  result: AsteroidsOracleCompletedResult
): ValidationAUC {
  for (const generation of result.generations) {
    validateGenerationWork(result, generation.environmentWork)
  }
  const generationWork = new Map(
    result.generations.map(({ generation, environmentWork }) => [
      generation,
      environmentWork.totalDecisions,
    ])
  )
  let area = 0
  let decisions = 0
  for (const candidate of result.validationSelection.candidates) {
    const work = generationWork.get(candidate.generation)
    if (work == null) {
      throw new Error(
        `Asteroids validation generation ${candidate.generation} has no environment work`
      )
    }
    if (!Number.isFinite(work) || work < 0) {
      throw new Error('Asteroids validation environment work must be finite')
    }
    area += candidate.validationRawReturn * work
    decisions += work
  }
  if (decisions === 0) {
    throw new Error(
      'Asteroids validation AUC requires measured environment work'
    )
  }
  return { normalized: area / decisions, decisions }
}

function validateGenerationWork(
  result: AsteroidsOracleCompletedResult,
  work: AsteroidsOracleCompletedResult['generations'][number]['environmentWork']
): void {
  for (const value of [
    work.preLearningDecisions,
    work.adaptationDecisions,
    work.frozenScoringDecisions,
    work.totalDecisions,
  ]) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(
        'Asteroids environment decisions must be non-negative integers'
      )
    }
  }
  if (
    work.totalDecisions !==
    work.preLearningDecisions +
      work.adaptationDecisions +
      work.fixedTopologyScoringDecisions +
      work.frozenScoringDecisions
  ) {
    throw new Error(
      'Asteroids environment decision phases do not sum to total work'
    )
  }
  if (result.ppoLearningBudget == null) {
    if (
      work.preLearningDecisions !== 0 ||
      work.adaptationDecisions !== 0 ||
      work.frozenScoringDecisions === 0
    ) {
      throw new Error('Vanilla Asteroids work must contain only frozen scoring')
    }
    return
  }
  if (
    work.preLearningDecisions === 0 ||
    work.adaptationDecisions === 0 ||
    work.frozenScoringDecisions === 0
  ) {
    throw new Error('PPO Asteroids work is missing a required evaluation phase')
  }
}

function summarizeArms(
  runs: readonly AsteroidsPPOStudyRun[]
): AsteroidsPPOArmSummary[] {
  const modes = new Set(runs.map(({ result }) => result.mode))
  return Array.from(modes, (mode): AsteroidsPPOArmSummary => {
    const matching = runs.filter(({ result }) => result.mode === mode)
    const completed = matching.flatMap(({ result }) =>
      result.status === 'completed' ? [result] : []
    )
    const validationAUCs = completed.map(
      (result) => computeValidationAUC(result).normalized
    )
    const frozenLearningDeltas = completed.flatMap((result) =>
      result.selectionPreLearningRawReturn == null
        ? []
        : [result.selectionRawReturn - result.selectionPreLearningRawReturn]
    )
    return {
      mode,
      completed: completed.length,
      failed: matching.length - completed.length,
      meanValidationAUC: meanOrNull(validationAUCs),
      medianValidationAUC: medianOrNull(validationAUCs),
      meanHeldOutRawReturn: meanOrNull(
        completed.map(({ inheritedTestRawReturn }) => inheritedTestRawReturn)
      ),
      meanFrozenLearningDelta: meanOrNull(frozenLearningDeltas),
      meanEvolutionDecisions: meanOrNull(
        completed.map((result) => computeValidationAUC(result).decisions)
      ),
    }
  })
}

function summarizePairedEffect(
  runs: readonly AsteroidsPPOStudyRun[],
  controlMode: Exclude<AsteroidsMode, 'ppo-lamarckian'>,
  bootstrapSamples: number,
  seed: string
): AsteroidsPPOPairedEffect | null {
  const controlByIdentity = new Map(
    runs
      .filter(({ result }) => result.mode === controlMode)
      .map((run) => [runIdentity(run), run.result] as const)
  )
  const pairs: Array<{
    learned: AsteroidsOracleCompletedResult
    control: AsteroidsOracleCompletedResult
  }> = []
  for (const learned of runs) {
    if (
      learned.result.mode !== 'ppo-lamarckian' ||
      learned.result.status !== 'completed'
    ) {
      continue
    }
    const control = controlByIdentity.get(runIdentity(learned))
    if (control?.status !== 'completed') continue
    pairs.push({ learned: learned.result, control })
  }
  if (pairs.length === 0) return null

  const aucDifferences = pairs.map(
    ({ learned, control }) =>
      computeValidationAUC(learned).normalized -
      computeValidationAUC(control).normalized
  )
  const relativeAUCs = pairs.map(({ learned, control }) => {
    const learnedAUC = computeValidationAUC(learned).normalized
    const controlAUC = computeValidationAUC(control).normalized
    return controlAUC === 0
      ? 0
      : (learnedAUC - controlAUC) / Math.abs(controlAUC)
  })
  const frozenDeltaDifferences = pairs.flatMap(({ learned, control }) => {
    if (
      learned.selectionPreLearningRawReturn == null ||
      control.selectionPreLearningRawReturn == null
    ) {
      return []
    }
    return [
      learned.selectionRawReturn -
        learned.selectionPreLearningRawReturn -
        (control.selectionRawReturn - control.selectionPreLearningRawReturn),
    ]
  })
  return {
    control: controlMode,
    completedPairs: pairs.length,
    configuredWorkMatchedPairs: pairs.filter(({ learned, control }) =>
      configuredWorkMatches(learned, control)
    ).length,
    meanValidationAUCDifference: mean(aucDifferences),
    medianValidationAUCRelativeDifference: median(relativeAUCs),
    validationAUCDifference95: bootstrapMeanInterval(
      aucDifferences,
      bootstrapSamples,
      seed
    ),
    meanHeldOutRawReturnDifference: mean(
      pairs.map(
        ({ learned, control }) =>
          learned.inheritedTestRawReturn - control.inheritedTestRawReturn
      )
    ),
    meanFrozenLearningDeltaDifference: meanOrNull(frozenDeltaDifferences),
  }
}

function decideStudy(
  phase: AsteroidsPPOStudyPhase,
  requestedRuns: number,
  arms: readonly AsteroidsPPOArmSummary[],
  effects: readonly AsteroidsPPOPairedEffect[]
): Pick<AsteroidsPPOStudySummary, 'recommendation' | 'reasons'> {
  if (phase === 'development') {
    return {
      recommendation: 'development-only',
      reasons: [
        'Development runs select configuration; they cannot claim efficacy.',
      ],
    }
  }
  if (requestedRuns < CONFIRMATION_MINIMUM_RUNS) {
    return {
      recommendation: 'insufficient-evidence',
      reasons: [
        `Confirmation requires at least ${CONFIRMATION_MINIMUM_RUNS} preregistered paired runs.`,
      ],
    }
  }
  const failed = arms.reduce((total, arm) => total + arm.failed, 0)
  if (failed > 0) {
    return {
      recommendation: 'no-go',
      reasons: [`Confirmation contains ${failed} failed arm runs.`],
    }
  }
  const noUpdate = effects.find(({ control }) => control === 'ppo-no-update')
  const vanilla = effects.find(({ control }) => control === 'vanilla')
  if (noUpdate == null || noUpdate.completedPairs < requestedRuns) {
    return {
      recommendation: 'insufficient-evidence',
      reasons: ['Confirmation is missing complete Lamarckian/no-update pairs.'],
    }
  }
  if (noUpdate.configuredWorkMatchedPairs !== noUpdate.completedPairs) {
    return {
      recommendation: 'no-go',
      reasons: ['Lamarckian and no-update configured work does not match.'],
    }
  }
  const [lowerBound] = noUpdate.validationAUCDifference95
  const heldOutPositive =
    noUpdate.meanHeldOutRawReturnDifference > 0 &&
    (vanilla == null || vanilla.meanHeldOutRawReturnDifference > 0)
  if (
    lowerBound > 0 &&
    noUpdate.medianValidationAUCRelativeDifference >=
      MINIMUM_RELATIVE_AUC_IMPROVEMENT &&
    heldOutPositive
  ) {
    return {
      recommendation: 'go',
      reasons: [
        'Validation AUC improves over the work-matched no-update control with a positive 95% interval.',
        'Median relative AUC improvement is at least 10%.',
        'Held-out return has the same positive direction.',
      ],
    }
  }
  if (
    noUpdate.meanValidationAUCDifference > 0 &&
    noUpdate.meanHeldOutRawReturnDifference >= 0
  ) {
    return {
      recommendation: 'narrow-go',
      reasons: [
        'The paired direction is positive, but the full confirmation go gate did not pass.',
      ],
    }
  }
  return {
    recommendation: 'no-go',
    reasons: [
      'Lifetime-local Lamarckian PPO did not improve both validation AUC and held-out return over no-update.',
    ],
  }
}

function configuredWorkMatches(
  left: AsteroidsOracleCompletedResult,
  right: AsteroidsOracleCompletedResult
): boolean {
  return (
    left.inputEncoding === right.inputEncoding &&
    left.populationSize === right.populationSize &&
    left.trainingEpisodes === right.trainingEpisodes &&
    left.validationEpisodes === right.validationEpisodes &&
    left.testEpisodes === right.testEpisodes &&
    left.maxEpisodeSteps === right.maxEpisodeSteps &&
    left.generations.length === right.generations.length &&
    (left.ppoLearningBudget == null) === (right.ppoLearningBudget == null)
  )
}

function runIdentity(run: Pick<AsteroidsPPOStudyRun, 'run' | 'seed'>): string {
  return `${run.run}:${run.seed}`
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
  if (values.length === 0) return 0
  const position = (values.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const lowerValue = values[lower] as number
  const upperValue = values[upper] as number
  return lowerValue + (upperValue - lowerValue) * (position - lower)
}

function meanOrNull(values: readonly number[]): number | null {
  return values.length === 0 ? null : mean(values)
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function medianOrNull(values: readonly number[]): number | null {
  return values.length === 0 ? null : median(values)
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const right = sorted[middle] as number
  if (sorted.length % 2 !== 0) return right
  const left = sorted[middle - 1] as number
  return (left + right) / 2
}
