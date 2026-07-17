import type {
  AnyGenome,
  ConfigData,
  EvaluationResult,
  EvaluationTelemetryRecord,
  FitnessData,
  GenomeEntries,
  GenomeEntry,
  GenomeOptions,
  InitConfig,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { RNG } from '@neat-evolution/utils'
import type { EvaluationTransaction } from './EvaluationTransaction.js'

export type { FitnessData }

export interface EvaluationContext {
  evaluateIndependent: (entry: GenomeEntry) => Promise<EvaluationResult>
  evaluateIndependentBatch: (
    entries: Array<GenomeEntry>
  ) => Promise<EvaluationResult[]>
  evaluateGroup: (entries: Array<GenomeEntry>) => Promise<EvaluationResult[]>
}

export interface Evaluator<EFO = unknown> {
  environment: Environment<EFO>

  initGenomeFactory: <CD extends ConfigData>(
    configData: CD,
    genomeOptions: GenomeOptions,
    initConfig: InitConfig
  ) => Promise<void>

  evaluate: (genomeEntries: GenomeEntries, rng: RNG) => EvaluationTransaction

  /** Retrieve telemetry from the latest committed evaluation transaction. */
  getTelemetry?: (
    genome: AnyGenome
  ) => readonly EvaluationTelemetryRecord[] | undefined
}
