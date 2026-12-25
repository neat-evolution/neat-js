import type {
  AnyGenome,
  EvaluationOutcome,
  EvaluationResult,
  EvaluationTelemetryRecord,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import {
  type EvaluationSchedule,
  type EvaluationSchedulerContext,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import {
  createExecutor,
  type ExecutorFactory,
  type StaticExecutor,
} from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'
import { EvaluationAccumulator } from './EvaluationAccumulator.js'
import { createEvaluationTransaction } from './EvaluationTransaction.js'
import type { Evaluator } from './Evaluator.js'
import type { GenomeEntries, GenomeEntry } from './GenomeEntries.js'
import type { LocalEvaluatorOptions } from './LocalEvaluatorOptions.js'
import {
  scoreGroup,
  scoreIndependent,
  scoreIndependentBatch,
} from './scoreExecutors.js'
import type { AnyErasedAlgorithm } from './types.js'

/** Scores a population in this thread, with the same transactions as workers. */
export class LocalEvaluator<EFO> implements Evaluator<EFO> {
  public readonly algorithm: AnyErasedAlgorithm
  public readonly environment: Environment<EFO>

  private readonly executorFactory: ExecutorFactory
  private readonly schedule: EvaluationSchedule
  private readonly telemetry?: MetricSink
  private readonly telemetryByGenome = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()

  constructor(
    algorithm: AnyErasedAlgorithm,
    environment: Environment<EFO>,
    options: LocalEvaluatorOptions = {}
  ) {
    this.algorithm = algorithm
    this.environment = environment
    this.executorFactory = options.createExecutor ?? createExecutor
    this.schedule = options.schedule ?? new IndependentEvaluationSchedule()
    if (options.telemetry != null) this.telemetry = options.telemetry
  }

  /** Nothing to prepare: genomes are scored where they already are. */
  async initGenomeFactory(): Promise<void> {}

  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined {
    return this.telemetryByGenome.get(genome)
  }

  evaluate(genomeEntries: GenomeEntries, rng: RNG) {
    const entries = Array.from(genomeEntries)
    const accumulator = new EvaluationAccumulator(this.telemetryByGenome)
    const context = this.createEvaluationContext(accumulator, rng)
    const schedule = this.schedule

    return createEvaluationTransaction({
      results: () => schedule.evaluate(context, entries),
      onCommit: () => accumulator.commit(),
      onAbort: () => accumulator.abort(),
    })
  }

  private createEvaluationContext(
    accumulator: EvaluationAccumulator,
    rng: RNG
  ): EvaluationSchedulerContext {
    return {
      parallelism: 1,
      evaluateIndependent: async (entry, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const outcome = await scoreIndependent(
          this.environment,
          this.createExecutor(entry),
          this.telemetry,
          seed
        )
        return this.stageOne(accumulator, entry, outcome, evaluationIndex)
      },
      evaluateIndependentBatch: async (entries, seeds) => {
        const evaluationIndexes = entries.map(() =>
          accumulator.beginEvaluation()
        )
        const outcomes = await scoreIndependentBatch(
          this.environment,
          entries.map((entry) => this.createExecutor(entry)),
          this.telemetry,
          seeds
        )
        return entries.map((entry, index) => {
          const outcome = outcomes[index]
          const evaluationIndex = evaluationIndexes[index]
          if (outcome == null || evaluationIndex == null) {
            throw new Error(`Missing independent outcome at index ${index}`)
          }
          return this.stageOne(accumulator, entry, outcome, evaluationIndex)
        })
      },
      evaluateGroup: async (entries, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const outcomes = await scoreGroup(
          this.environment,
          entries.map((entry) => this.createExecutor(entry)),
          this.telemetry,
          seed
        )
        return accumulator.stage(entries, outcomes, evaluationIndex)
      },
      ...(this.telemetry != null ? { telemetry: this.telemetry } : {}),
      rng,
    }
  }

  private stageOne(
    accumulator: EvaluationAccumulator,
    entry: GenomeEntry,
    outcome: EvaluationOutcome,
    evaluationIndex: number
  ): EvaluationResult {
    const result = accumulator.stage([entry], [outcome], evaluationIndex)[0]
    if (result == null) throw new Error('Missing correlated evaluation result')
    return result
  }

  private createExecutor([, , genome]: GenomeEntry): StaticExecutor {
    return this.executorFactory(this.algorithm.createPhenotype(genome))
  }
}
