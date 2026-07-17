import type {
  AnyGenome,
  EvaluationOutcome,
  EvaluationResult,
  EvaluationTelemetryRecord,
  GenomeEntry,
  WritebackPayload,
} from '@neat-evolution/core'
import type { AnyAlgorithm } from './types.js'

export class EvaluationAccumulator {
  private readonly algorithm: AnyAlgorithm
  private readonly entryOrder: Map<AnyGenome, number>
  private readonly pendingWritebacks = new Map<AnyGenome, WritebackPayload>()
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
    algorithm: AnyAlgorithm,
    entries: readonly GenomeEntry[],
    committedTelemetry: WeakMap<AnyGenome, readonly EvaluationTelemetryRecord[]>
  ) {
    this.algorithm = algorithm
    this.committedTelemetry = committedTelemetry
    this.entryOrder = new Map()
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index]
      if (entry != null && !this.entryOrder.has(entry[2])) {
        this.entryOrder.set(entry[2], index)
      }
    }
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

      const genome = entry[2]
      if (outcome.writeback != null) {
        if (!this.entryOrder.has(genome)) {
          throw new Error(
            `Lamarckian writeback targets a genome outside the evaluation transaction at species ${entry[0]}, organism ${entry[1]}`
          )
        }
        if (this.pendingWritebacks.has(genome)) {
          throw new Error(
            `Multiple Lamarckian writebacks for species ${entry[0]}, organism ${entry[1]} cannot be merged safely`
          )
        }
        this.pendingWritebacks.set(genome, outcome.writeback)
      }
      if (outcome.telemetry != null) {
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

    const writebacks = [...this.pendingWritebacks].sort(
      ([left], [right]) =>
        (this.entryOrder.get(left) ?? Number.MAX_SAFE_INTEGER) -
        (this.entryOrder.get(right) ?? Number.MAX_SAFE_INTEGER)
    )

    // Validate every algorithm-specific writeback against an isolated clone
    // before mutating any inherited genome.
    for (const [genome, payload] of writebacks) {
      this.algorithm.writeBackWeights(genome.clone(), payload)
    }
    for (const [genome, payload] of writebacks) {
      this.algorithm.writeBackWeights(genome, payload)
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
    this.pendingWritebacks.clear()
    this.pendingTelemetry.clear()
    this.closed = true
  }
}
