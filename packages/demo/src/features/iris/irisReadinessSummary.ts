import type { IrisOracleResult } from './irisOracle.ts'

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

export interface IrisReadinessArmSummary {
  algorithm: string
  completed: number
  failed: number
  target: RateInterval
  heldOutAccuracy: MeanInterval | undefined
  speciesCollapseRuns: number
}

export interface IrisReadinessSummary {
  intervalMethod: 'normal-approximation-95'
  arms: IrisReadinessArmSummary[]
}

/** Build readiness statistics from the exact raw cases written to the report. */
export function createIrisReadinessSummary(
  runs: readonly IrisReadinessRun[]
): IrisReadinessSummary {
  const grouped = new Map<string, IrisReadinessRun[]>()
  for (const run of runs) {
    const group = grouped.get(run.result.algorithm)
    if (group == null) grouped.set(run.result.algorithm, [run])
    else group.push(run)
  }

  return {
    intervalMethod: 'normal-approximation-95',
    arms: Array.from(grouped.values(), summarizeArm),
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
  return {
    algorithm: first.result.algorithm,
    completed: completed.length,
    failed: runs.length - completed.length,
    target: rateInterval(targets, runs.length),
    heldOutAccuracy: meanInterval(
      completed.map(({ heldOutAccuracy }) => heldOutAccuracy)
    ),
    speciesCollapseRuns: completed.filter(
      ({ speciesStability }) =>
        speciesStability.minimumActiveSpecies <= 2 ||
        speciesStability.minimumEffectiveSpecies <= 1.25 ||
        speciesStability.maximumLargestSpeciesShare >= 0.9
    ).length,
  }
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
