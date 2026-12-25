import type {
  AnyGenome,
  EvaluationOutcome,
  EvaluationResult,
  EvaluationTelemetryRecord,
  GenomeEntry,
} from '@neat-evolution/core'

export class EvaluationAccumulator {
  private readonly pendingTelemetry = new Map<
    AnyGenome,
    EvaluationTelemetryRecord[]
  >()
  private readonly committedTelemetry: WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >
  private nextEvaluationIndex = 0
  private closed = false

  constructor(
    committedTelemetry: WeakMap<AnyGenome, readonly EvaluationTelemetryRecord[]>
  ) {
    this.committedTelemetry = committedTelemetry
  }

  beginEvaluation(): number {
    if (this.closed) {
      throw new Error('Evaluation accumulator is closed')
    }
    const evaluationIndex = this.nextEvaluationIndex
    this.nextEvaluationIndex++
    return evaluationIndex
  }

  stage(
    entries: readonly GenomeEntry[],
    outcomes: readonly EvaluationOutcome[],
    evaluationIndex = this.beginEvaluation()
  ): EvaluationResult[] {
    if (this.closed) {
      throw new Error('Evaluation accumulator is closed')
    }
    if (entries.length !== outcomes.length) {
      throw new Error(
        `Expected ${entries.length} evaluation outcomes, received ${outcomes.length}`
      )
    }

    return entries.map((entry, participantIndex) => {
      const outcome = outcomes[participantIndex]
      if (outcome == null) {
        throw new Error(
          `Missing evaluation outcome at participant index ${participantIndex}`
        )
      }
      if (!Number.isFinite(outcome.fitness)) {
        throw new Error(
          `Fitness must be finite for species ${entry[0]}, organism ${entry[1]}`
        )
      }

      if (outcome.telemetry != null) {
        const genome = entry[2]
        let records = this.pendingTelemetry.get(genome)
        if (records == null) {
          records = []
          this.pendingTelemetry.set(genome, records)
        }
        records.push({
          evaluationIndex,
          participantIndex,
          values: outcome.telemetry,
        })
      }

      return {
        speciesIndex: entry[0],
        organismIndex: entry[1],
        ...outcome,
      }
    })
  }

  commit(): void {
    if (this.closed) {
      throw new Error('Evaluation accumulator is closed')
    }
    for (const [genome, records] of this.pendingTelemetry) {
      this.committedTelemetry.set(genome, Object.freeze([...records]))
    }
    this.close()
  }

  abort(): void {
    if (this.closed) return
    this.close()
  }

  private close(): void {
    this.pendingTelemetry.clear()
    this.closed = true
  }
}
