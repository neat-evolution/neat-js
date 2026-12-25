import type {
  AnyGenome,
  EvaluationTelemetryRecord,
  FitnessData,
  GenomeEntries,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { RNG } from '@neat-evolution/utils'
import type { EvaluationTransaction } from './EvaluationTransaction.ts'

export type { FitnessData }

export interface Evaluator<EFO = unknown> {
  environment: Environment<EFO>

  evaluate: (genomeEntries: GenomeEntries, rng: RNG) => EvaluationTransaction

  /** Retrieve telemetry from the latest committed evaluation transaction. */
  getTelemetry?: (
    genome: AnyGenome
  ) => readonly EvaluationTelemetryRecord[] | undefined
}
