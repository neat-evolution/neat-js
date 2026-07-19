import type {
  AnyGenome,
  ConfigData,
  EvaluationOutcome,
  EvaluationResult,
  EvaluationTelemetryRecord,
  GenomeOptions,
  InitConfig,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import {
  type EvaluationSchedule,
  type EvaluationSchedulerContext,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import {
  type AnyErasedAlgorithm,
  createEvaluationTransaction,
  EvaluationAccumulator,
  type Evaluator,
  type FitnessData,
  type GenomeEntries,
  type GenomeEntry,
} from '@neat-evolution/evaluator'
import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'
import {
  type CallOptions,
  Dispatcher,
  WorkerPool,
} from '@neat-evolution/worker-runtime'

import {
  type EvaluateGenomeResult,
  type EvaluateGroupResult,
  type EvaluateIndependentBatchResult,
  initEvaluator,
  initGenomeFactory as initGenomeFactoryAction,
  type RecordMetricsPayload,
  recordMetrics,
  requestEvaluateGenome,
  requestEvaluateGroup,
  requestEvaluateIndependentBatch,
  terminate as terminateAction,
} from './actions.js'
import {
  summarizeWorkerEvaluationPerformance,
  type WorkerEvaluationPageSummary,
  type WorkerEvaluationPerformanceSummary,
} from './WorkerEvaluationPerformance.js'
import type { WorkerEvaluatorOptions } from './WorkerEvaluatorOptions.js'

export class WorkerEvaluator<EFO = unknown> implements Evaluator<EFO> {
  public readonly algorithm: AnyErasedAlgorithm
  public readonly algorithmModuleSpecifier: string
  public readonly enableAsync = true

  public readonly environment: Environment<EFO>

  public readonly taskCount: number
  public readonly threadCount: number
  public readonly taskModuleSpecifier: string
  public readonly executorModuleSpecifier: string
  public readonly executorCacheMaxSize: number
  public readonly runtimeModuleSpecifiers: Record<string, string> | undefined
  public readonly runtimeData: Record<string, unknown> | undefined
  public readonly initPromise: Promise<void>

  private readonly pool: WorkerPool
  private readonly dispatcher: Dispatcher
  private readonly callOptions: CallOptions
  private readonly shutdownTimeoutMs: number | undefined
  private readonly signal: AbortSignal | undefined
  private readonly abortHandler: (() => void) | undefined
  private terminatePromise: Promise<void> | undefined

  private readonly telemetryByGenome = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()
  private readonly telemetry: MetricSink | undefined
  private lastPerformanceSummary: WorkerEvaluationPerformanceSummary | undefined

  /**
   * Evaluation schedule determining how genomes are evaluated.
   * Defaults to IndependentEvaluationSchedule.
   */
  private readonly schedule: EvaluationSchedule

  constructor(
    algorithm: AnyErasedAlgorithm,
    environment: Environment<EFO>,
    options: WorkerEvaluatorOptions
  ) {
    this.algorithm = algorithm
    this.algorithmModuleSpecifier =
      options.algorithmModuleSpecifier ?? algorithm.moduleSpecifier
    this.environment = environment

    this.taskCount = options.taskCount
    this.threadCount = options.threadCount
    this.executorModuleSpecifier = options.executorModuleSpecifier
    this.taskModuleSpecifier = options.taskModuleSpecifier
    this.executorCacheMaxSize = options.executorCacheMaxSize ?? 0
    this.runtimeModuleSpecifiers = options.runtimeModuleSpecifiers
    this.runtimeData = options.runtimeData
    this.telemetry = options.telemetry
    this.callOptions = {
      ...(options.callTimeoutMs != null
        ? { timeout: options.callTimeoutMs }
        : {}),
      ...(options.signal != null ? { signal: options.signal } : {}),
    }
    this.shutdownTimeoutMs = options.shutdownTimeoutMs
    this.signal = options.signal

    // Use provided workerScriptUrl or fall back to default (works in Node.js, not Vite)
    const workerScriptUrl =
      options.workerScriptUrl ??
      new URL('./workerEvaluatorScript.js', import.meta.url)

    this.pool = new WorkerPool({
      threadCount: options.threadCount,
      taskCount: options.taskCount,
      workerScriptUrl,
      workerOptions: {
        name: 'WorkerEvaluator',
        type: 'module',
      },
      ...(options.startupTimeoutMs != null
        ? { startupTimeoutMs: options.startupTimeoutMs }
        : {}),
      ...(options.shutdownTimeoutMs != null
        ? { shutdownTimeoutMs: options.shutdownTimeoutMs }
        : {}),
    })

    this.dispatcher = new Dispatcher(this.pool, {
      ...(options.callTimeoutMs != null
        ? { callTimeoutMs: options.callTimeoutMs }
        : {}),
    })

    this.initPromise = this.initWorkers()
    this.abortHandler =
      this.signal == null
        ? undefined
        : () => {
            this.terminatePromise ??= this.dispatcher
              .terminate({
                mode: 'cancel',
                reason: this.signal?.reason,
                ...(this.shutdownTimeoutMs != null
                  ? { timeout: this.shutdownTimeoutMs }
                  : {}),
              })
              .catch(() => undefined)
          }
    if (this.signal?.aborted === true) {
      this.abortHandler?.()
    } else if (this.abortHandler != null) {
      this.signal?.addEventListener('abort', this.abortHandler, { once: true })
    }

    // Initialize the schedule with its independent default.
    this.schedule = options.schedule ?? new IndependentEvaluationSchedule()
  }

  async initWorkers() {
    // Wait for workers to be ready before sending init messages
    await this.pool.ready()

    const data: import('./actions.js').InitPayload = {
      algorithmModuleSpecifier: this.algorithmModuleSpecifier,
      executorModuleSpecifier: this.executorModuleSpecifier,
      taskModuleSpecifier: this.taskModuleSpecifier,
      taskData: this.environment.toFactoryOptions(),
      executorCacheMaxSize: this.executorCacheMaxSize,
      ...(this.runtimeModuleSpecifiers
        ? { runtimeModuleSpecifiers: this.runtimeModuleSpecifiers }
        : {}),
      ...(this.runtimeData ? { runtimeData: this.runtimeData } : {}),
    }

    // Serialize sink config and register one handler for buffered worker metrics.
    if (this.telemetry != null) {
      const metricSinkConfig = this.telemetry.toJSON()
      if (metricSinkConfig.wantedMetrics.length > 0) {
        data.metricSinkConfig = metricSinkConfig
        const telemetry = this.telemetry
        this.dispatcher.addMessageHandler(recordMetrics, (message) => {
          const payload = message.payload as RecordMetricsPayload
          for (const record of payload.records) {
            telemetry.record(record.metric, record.value)
          }
        })
      }
    }

    await this.dispatcher.broadcast(initEvaluator(data), this.callOptions)
  }

  async initGenomeFactory<CD extends ConfigData>(
    configData: CD,
    genomeOptions: GenomeOptions,
    initConfig: InitConfig
  ) {
    await this.initPromise
    await this.dispatcher.broadcast(
      initGenomeFactoryAction({
        configData,
        genomeOptions,
        initConfig,
      }),
      this.callOptions
    )
  }

  async terminate() {
    this.terminatePromise ??= this.terminateWorkers()
    await this.terminatePromise
  }

  private async terminateWorkers(): Promise<void> {
    if (this.abortHandler != null) {
      this.signal?.removeEventListener('abort', this.abortHandler)
    }
    const initialized = await this.initPromise.then(
      () => true,
      () => false
    )
    if (initialized) {
      await this.dispatcher
        .broadcast(terminateAction(null), {
          ...(this.callOptions.timeout != null
            ? { timeout: this.callOptions.timeout }
            : {}),
        })
        .catch(() => undefined)
    }
    await this.dispatcher.terminate({
      mode: 'cancel',
      ...(this.shutdownTimeoutMs != null
        ? { timeout: this.shutdownTimeoutMs }
        : {}),
    })
  }

  evaluate(genomeEntries: GenomeEntries, rng: RNG) {
    const entries = Array.from(genomeEntries)
    const startedAt = performance.now()
    const pagePerformance: WorkerEvaluationPageSummary[] = []
    const accumulator = new EvaluationAccumulator(
      this.algorithm,
      entries,
      this.telemetryByGenome
    )
    const context = this.createEvaluationContext(
      accumulator,
      rng,
      pagePerformance
    )
    const schedule = this.schedule
    const initPromise = this.initPromise

    return createEvaluationTransaction({
      async *results(): AsyncIterable<FitnessData> {
        await initPromise
        yield* schedule.evaluate(context, entries)
      },
      onCommit: () => {
        accumulator.commit()
        this.lastPerformanceSummary = summarizeWorkerEvaluationPerformance(
          pagePerformance,
          performance.now() - startedAt,
          this.threadCount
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
      parallelism: this.threadCount,
      evaluateIndependent: async (entry, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const outcome = await this.evaluateGenomeEntry(entry, seed)
        return this.stageOne(accumulator, entry, outcome, evaluationIndex)
      },
      evaluateIndependentBatch: async (entries, seeds) => {
        const pageStartedAt = performance.now()
        const evaluationIndexes = entries.map(() =>
          accumulator.beginEvaluation()
        )
        const result =
          await this.dispatcher.call<EvaluateIndependentBatchResult>(
            requestEvaluateIndependentBatch({
              genomeOptions: entries.map(([, , genome]) =>
                genome.toFactoryOptions()
              ),
              ...(typeof seeds === 'string'
                ? { seed: seeds }
                : seeds == null
                  ? {}
                  : { seeds: [...seeds] }),
            }),
            this.callOptions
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
        const result = await this.dispatcher.call<EvaluateGroupResult>(
          requestEvaluateGroup({
            genomeOptions: entries.map(([, , genome]) =>
              genome.toFactoryOptions()
            ),
            seed,
          }),
          this.callOptions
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

  /** Evaluate one genome and return its enriched, uncorrelated worker outcome. */
  private async evaluateGenomeEntry(
    genomeEntry: GenomeEntry,
    seed?: string
  ): Promise<EvaluationOutcome> {
    await this.initPromise
    const [, , genome] = genomeEntry
    const result = await this.dispatcher.call<EvaluateGenomeResult>(
      requestEvaluateGenome({
        genomeOptions: genome.toFactoryOptions(),
        seed,
      }),
      this.callOptions
    )

    return result.outcome
  }
}
