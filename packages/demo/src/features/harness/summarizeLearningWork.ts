import type { AnyGenome, EvaluationTelemetryRecord } from '@neat-evolution/core'

export interface LearningWorkSummary {
  learnerUpdates: number
  learnerSamples: number
  updatedParameters: number
  numericRefreshes: number
  fullRedevelopments: number
  zeroGradientUpdates: number
  zeroDisplacementUpdates: number
  redevelopmentTimeMs: number
}

interface EvaluationTelemetryReader {
  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined
}

/** Summarize the actual champion-local work recorded by evaluation telemetry. */
export function summarizeLearningWork(
  evaluator: unknown,
  genome: AnyGenome
): LearningWorkSummary {
  const summary: LearningWorkSummary = {
    learnerUpdates: 0,
    learnerSamples: 0,
    updatedParameters: 0,
    numericRefreshes: 0,
    fullRedevelopments: 0,
    zeroGradientUpdates: 0,
    zeroDisplacementUpdates: 0,
    redevelopmentTimeMs: 0,
  }
  if (!isEvaluationTelemetryReader(evaluator)) return summary

  for (const record of evaluator.getTelemetry(genome) ?? []) {
    const updates = record.values['learner-updates']
    if (Array.isArray(updates)) {
      for (const update of updates) {
        if (!isRecord(update)) continue
        summary.learnerUpdates++
        summary.learnerSamples += finiteField(update, 'samples')
        const optimizer = update.optimizer
        if (isRecord(optimizer)) {
          summary.updatedParameters += finiteField(
            optimizer,
            'updatedParameterCount'
          )
        }
      }
    }

    const development = record.values['development-epoch']
    if (!isRecord(development)) continue
    summary.numericRefreshes += finiteField(development, 'numericRefreshCount')
    summary.fullRedevelopments += finiteField(
      development,
      'fullRedevelopmentCount'
    )
    summary.zeroGradientUpdates += finiteField(
      development,
      'zeroGradientUpdateCount'
    )
    summary.zeroDisplacementUpdates += finiteField(
      development,
      'zeroDisplacementUpdateCount'
    )
    summary.redevelopmentTimeMs += finiteField(
      development,
      'fullRedevelopmentTimeMs'
    )
  }
  return summary
}

function isEvaluationTelemetryReader(
  value: unknown
): value is EvaluationTelemetryReader {
  return (
    isRecord(value) &&
    'getTelemetry' in value &&
    typeof value.getTelemetry === 'function'
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteField(record: Record<string, unknown>, key: string): number {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
