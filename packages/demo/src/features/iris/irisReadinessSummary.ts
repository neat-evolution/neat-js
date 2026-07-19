import type { IrisOracleResult } from './irisOracle.js'

const NORMAL_95 = 1.959963984540054

export interface IrisReadinessRun {
  run: number
  seed: string
  result: IrisOracleResult
}

export interface MeanInterval {
  count: number
  mean: number
  lower95: number
  upper95: number
}

export interface RateInterval {
  count: number
  total: number
  rate: number
  lower95: number
  upper95: number
}

export interface IrisTopologyRetentionSummary {
  count: number
  scoreDelta: MeanInterval | undefined
  minimumScoreDelta: number | undefined
}

export interface IrisReadinessArmSummary {
  algorithm: string
  mode: string
  completed: number
  failed: number
  target: RateInterval
  heldOutAccuracy: MeanInterval | undefined
  zeroFinalLinkChampions: number
  missingActiveOwnerTelemetry: number
  speciesCollapseRuns: number
  topologyRetention:
    | {
        changed: IrisTopologyRetentionSummary
        unchanged: IrisTopologyRetentionSummary
      }
    | undefined
}

export interface IrisReadinessPairSummary {
  algorithm: string
  learnedMode: string
  pairedCount: number
  selectionFitnessDifference: MeanInterval | undefined
  heldOutFitnessDifference: MeanInterval | undefined
  heldOutAccuracyDifference: MeanInterval | undefined
}

export interface IrisReadinessSummary {
  intervalMethod: 'normal-approximation-95'
  arms: IrisReadinessArmSummary[]
  pairedEffects: IrisReadinessPairSummary[]
}

/** Build readiness statistics from the exact raw cases written to the report. */
export function createIrisReadinessSummary(
  runs: readonly IrisReadinessRun[]
): IrisReadinessSummary {
  const grouped = new Map<string, IrisReadinessRun[]>()
  for (const run of runs) {
    const key = `${run.result.algorithm}/${run.result.mode}`
    const group = grouped.get(key)
    if (group == null) grouped.set(key, [run])
    else group.push(run)
  }

  const arms = Array.from(grouped.values(), summarizeArm)
  const pairedEffects: IrisReadinessPairSummary[] = []
  const algorithms = new Set(runs.map(({ result }) => result.algorithm))
  for (const algorithm of algorithms) {
    const vanilla = runs.filter(
      ({ result }) =>
        result.algorithm === algorithm && result.mode === 'vanilla'
    )
    const vanillaByIdentity = new Map(
      vanilla.map((run) => [runIdentity(run), run.result] as const)
    )
    const learnedModes = new Set(
      runs
        .filter(
          ({ result }) =>
            result.algorithm === algorithm && result.mode !== 'vanilla'
        )
        .map(({ result }) => result.mode)
    )
    for (const learnedMode of learnedModes) {
      const selectionFitnessDifferences: number[] = []
      const heldOutFitnessDifferences: number[] = []
      const heldOutAccuracyDifferences: number[] = []
      for (const learned of runs) {
        if (
          learned.result.algorithm !== algorithm ||
          learned.result.mode !== learnedMode ||
          learned.result.status !== 'completed'
        ) {
          continue
        }
        const vanillaResult = vanillaByIdentity.get(runIdentity(learned))
        if (vanillaResult?.status !== 'completed') continue
        selectionFitnessDifferences.push(
          learned.result.selectionFitness - vanillaResult.selectionFitness
        )
        heldOutFitnessDifferences.push(
          learned.result.inheritedTestFitness -
            vanillaResult.inheritedTestFitness
        )
        heldOutAccuracyDifferences.push(
          learned.result.inheritedTestAccuracy -
            vanillaResult.inheritedTestAccuracy
        )
      }
      pairedEffects.push({
        algorithm,
        learnedMode,
        pairedCount: selectionFitnessDifferences.length,
        selectionFitnessDifference: meanInterval(selectionFitnessDifferences),
        heldOutFitnessDifference: meanInterval(heldOutFitnessDifferences),
        heldOutAccuracyDifference: meanInterval(heldOutAccuracyDifferences),
      })
    }
  }

  return {
    intervalMethod: 'normal-approximation-95',
    arms,
    pairedEffects,
  }
}

function summarizeArm(
  runs: readonly IrisReadinessRun[]
): IrisReadinessArmSummary {
  const first = runs[0]
  if (first == null) throw new Error('Iris readiness arm cannot be empty')
  const completed = runs.flatMap(({ result }) =>
    result.status === 'completed' ? [result] : []
  )
  const targets = completed.filter(
    ({ firstTargetGeneration }) => firstTargetGeneration != null
  ).length
  const learned = completed.filter(
    ({ learningWork }) => learningWork.learnerUpdates > 0
  )
  const changed = learned.filter(({ learningWork }) =>
    topologyChanged(learningWork)
  )
  const unchanged = learned.filter(
    ({ learningWork }) => !topologyChanged(learningWork)
  )
  return {
    algorithm: first.result.algorithm,
    mode: first.result.mode,
    completed: completed.length,
    failed: runs.length - completed.length,
    target: rateInterval(targets, runs.length),
    heldOutAccuracy: meanInterval(
      completed.map(({ inheritedTestAccuracy }) => inheritedTestAccuracy)
    ),
    zeroFinalLinkChampions: learned.filter(
      ({ learningWork }) => learningWork.redevelopedLinks === 0
    ).length,
    missingActiveOwnerTelemetry: learned.filter(
      ({ learningWork }) =>
        learningWork.fixedOwners > 0 &&
        learningWork.updatedParameters > 0 &&
        learningWork.activeOwners === 0
    ).length,
    speciesCollapseRuns: completed.filter(
      ({ speciesStability }) =>
        speciesStability.minimumActiveSpecies <= 2 ||
        speciesStability.minimumEffectiveSpecies <= 1.25 ||
        speciesStability.maximumLargestSpeciesShare >= 0.9
    ).length,
    topologyRetention:
      learned.length === 0
        ? undefined
        : {
            changed: summarizeRetention(changed),
            unchanged: summarizeRetention(unchanged),
          },
  }
}

function summarizeRetention(
  results: readonly Extract<IrisOracleResult, { status: 'completed' }>[]
): IrisTopologyRetentionSummary {
  const deltas = results.flatMap(({ learningWork }) => {
    const online = learningWork.onlineAdaptationScore
    const final = learningWork.redevelopedFinalScore
    return online == null || final == null ? [] : [final - online]
  })
  return {
    count: results.length,
    scoreDelta: meanInterval(deltas),
    minimumScoreDelta: deltas.length === 0 ? undefined : Math.min(...deltas),
  }
}

function topologyChanged(
  work: Extract<IrisOracleResult, { status: 'completed' }>['learningWork']
): boolean {
  if (work.fixedTopologyHash != null && work.redevelopedTopologyHash != null) {
    return work.fixedTopologyHash !== work.redevelopedTopologyHash
  }
  return (
    work.addedNodes > 0 ||
    work.removedNodes > 0 ||
    work.addedLinks > 0 ||
    work.removedLinks > 0
  )
}

function runIdentity(run: Pick<IrisReadinessRun, 'run' | 'seed'>): string {
  return `${run.run}:${run.seed}`
}

function meanInterval(values: readonly number[]): MeanInterval | undefined {
  if (values.length === 0) return undefined
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  if (values.length === 1) {
    return { count: 1, mean, lower95: mean, upper95: mean }
  }
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (values.length - 1)
  const margin = NORMAL_95 * Math.sqrt(variance / values.length)
  return {
    count: values.length,
    mean,
    lower95: mean - margin,
    upper95: mean + margin,
  }
}

function rateInterval(count: number, total: number): RateInterval {
  if (total === 0) {
    return { count, total, rate: 0, lower95: 0, upper95: 0 }
  }
  const rate = count / total
  const squared = NORMAL_95 ** 2
  const denominator = 1 + squared / total
  const center = (rate + squared / (2 * total)) / denominator
  const margin =
    (NORMAL_95 / denominator) *
    Math.sqrt((rate * (1 - rate)) / total + squared / (4 * total ** 2))
  return {
    count,
    total,
    rate,
    lower95: Math.max(0, center - margin),
    upper95: Math.min(1, center + margin),
  }
}
