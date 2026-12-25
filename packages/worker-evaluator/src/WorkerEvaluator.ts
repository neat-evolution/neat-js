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
  createEvaluationTransaction,
  EvaluationAccumulator,
  type Evaluator,
  type FitnessData,
  type GenomeEntries,
  type GenomeEntry,
} from '@neat-evolution/evaluator'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'
import type { Dispatcher } from '@neat-evolution/worker-runtime'

import {
  recordMetrics,
  requestEvaluateGenome,
  requestEvaluateGroup,
  requestEvaluateIndependentBatch,
} from './actions.ts'
import {
  summarizeWorkerEvaluationPerformance,
  type WorkerEvaluationPageSummary,
  type WorkerEvaluationPerformanceSummary,
} from './WorkerEvaluationPerformance.ts'

export interface WorkerEvaluatorOptions {
  /** Workers that called `registerEvaluator`. Whoever made the dispatcher also closes it. */
  dispatcher: Dispatcher
  /** Which genomes are scored together. Each one alone by default. */
  schedule?: EvaluationSchedule
  /** Receives the metrics that workers record. */
  telemetry?: MetricSink
}

/** Scores a population in workers. */
export class WorkerEvaluator<EFO = unknown> implements Evaluator<EFO> {
  public readonly environment: Environment<EFO>
  private readonly dispatcher: Dispatcher
  private readonly schedule: EvaluationSchedule
  private readonly telemetry: MetricSink | undefined
  private readonly telemetryByGenome = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()
  private lastPerformanceSummary: WorkerEvaluationPerformanceSummary | undefined

  constructor(
    environment: Environment<EFO>,
    { dispatcher, schedule, telemetry }: WorkerEvaluatorOptions
  ) {
    this.environment = environment
    this.dispatcher = dispatcher
    this.schedule = schedule ?? new IndependentEvaluationSchedule()
    this.telemetry = telemetry
    if (telemetry != null) {
      dispatcher.addMessageHandler(recordMetrics, (message) => {
        for (const { metric, value } of message.payload.records) {
          telemetry.record(metric, value)
        }
      })
    }
  }

  evaluate(genomeEntries: GenomeEntries, rng: RNG) {
    const entries = Array.from(genomeEntries)
    const startedAt = performance.now()
    const pagePerformance: WorkerEvaluationPageSummary[] = []
    const accumulator = new EvaluationAccumulator(this.telemetryByGenome)
    const context = this.createEvaluationContext(
      accumulator,
      rng,
      pagePerformance
    )
    const schedule = this.schedule

    return createEvaluationTransaction({
      results: (): AsyncIterable<FitnessData> =>
        schedule.evaluate(context, entries),
      onCommit: () => {
        accumulator.commit()
        this.lastPerformanceSummary = summarizeWorkerEvaluationPerformance(
          pagePerformance,
          performance.now() - startedAt,
          this.dispatcher.threadCount
        )
      },
      onAbort: () => accumulator.abort(),
    })
  }

  /** Retrieve records from the latest committed transaction for a genome. */
  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined {
    return this.telemetryByGenome.get(genome)
  }

  private createEvaluationContext(
    accumulator: EvaluationAccumulator,
    rng: RNG,
    pagePerformance: WorkerEvaluationPageSummary[]
  ): EvaluationSchedulerContext {
    return {
      parallelism: this.dispatcher.threadCount,
      evaluateIndependent: async (entry, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const [, , genome] = entry
        const { outcome } = await this.dispatcher.call(
          requestEvaluateGenome({
            genomeOptions: genome.toFactoryOptions(),
            seed,
          })
        )
        return this.stageOne(accumulator, entry, outcome, evaluationIndex)
      },
      evaluateIndependentBatch: async (entries, seeds) => {
        const pageStartedAt = performance.now()
        const evaluationIndexes = entries.map(() =>
          accumulator.beginEvaluation()
        )
        const result = await this.dispatcher.call(
          requestEvaluateIndependentBatch({
            genomeOptions: entries.map(([, , genome]) =>
              genome.toFactoryOptions()
            ),
            ...(typeof seeds === 'string'
              ? { seed: seeds }
              : seeds == null
                ? {}
                : { seeds: [...seeds] }),
          })
        )
        pagePerformance.push({
          ...result.performance,
          roundTripMs: performance.now() - pageStartedAt,
        })
        return entries.map((entry, index) => {
          const outcome = result.outcomes[index]
          const evaluationIndex = evaluationIndexes[index]
          if (outcome == null || evaluationIndex == null) {
            throw new Error(`Missing independent outcome at index ${index}`)
          }
          return this.stageOne(accumulator, entry, outcome, evaluationIndex)
        })
      },
      evaluateGroup: async (entries, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const result = await this.dispatcher.call(
          requestEvaluateGroup({
            genomeOptions: entries.map(([, , genome]) =>
              genome.toFactoryOptions()
            ),
            seed,
          })
        )
        return accumulator.stage(entries, result.outcomes, evaluationIndex)
      },
      ...(this.telemetry != null ? { telemetry: this.telemetry } : {}),
      rng,
    }
  }

  /** Performance of the latest committed evaluation transaction. */
  getLastPerformanceSummary(): WorkerEvaluationPerformanceSummary | undefined {
    return this.lastPerformanceSummary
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
}
