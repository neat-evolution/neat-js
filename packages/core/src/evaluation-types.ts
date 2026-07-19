import type { GenomeUpdate } from './GenomeUpdate.js'
import type { Algorithm, AlgorithmContext, Genome } from './index.js'

export type AnyAlgorithm<Ctx extends AlgorithmContext = AlgorithmContext> =
  Algorithm<Ctx>

export type AnyErasedAlgorithm = Algorithm<any>

export type AnyGenome<Ctx extends AlgorithmContext = AlgorithmContext> =
  Genome<Ctx>

export type AnyErasedGenome = Genome<any>

export type FitnessData = [
  speciesIndex: number,
  organismIndex: number,
  fitness: number,
]

/** Structured-cloneable metrics emitted by one evaluated executor. */
export type EvaluationTelemetry = Readonly<Record<string, unknown>>

/** One committed telemetry bag and its deterministic evaluation position. */
export interface EvaluationTelemetryRecord<
  TTelemetry extends EvaluationTelemetry = EvaluationTelemetry,
> {
  evaluationIndex: number
  participantIndex: number
  values: TTelemetry
}

/** Scores and exact learned candidate produced by a phased evaluation. */
export interface LearningEvaluation {
  onlineAdaptationScore: number
  learnedFixedTopologyScore?: number
  redevelopedFinalScore: number
  candidateId: string
  candidateUpdate: GenomeUpdate
}

/** Result produced by an environment for one executor before parent correlation. */
export interface EvaluationOutcome<
  TTelemetry extends EvaluationTelemetry = EvaluationTelemetry,
> {
  fitness: number
  learning?: LearningEvaluation
  writeback?: GenomeUpdate
  telemetry?: TTelemetry
}

/** Environment result correlated to its population position. */
export interface EvaluationResult<
  TTelemetry extends EvaluationTelemetry = EvaluationTelemetry,
> extends EvaluationOutcome<TTelemetry> {
  speciesIndex: number
  organismIndex: number
}

export function toFitnessData(result: EvaluationResult): FitnessData {
  return [result.speciesIndex, result.organismIndex, result.fitness]
}

export type GenomeEntry<G extends AnyGenome = AnyGenome> = [
  speciesIndex: number,
  organismIndex: number,
  genome: G,
]

export type GenomeEntries<G extends AnyGenome = AnyGenome> = Iterable<
  GenomeEntry<G>
>
