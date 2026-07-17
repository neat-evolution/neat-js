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
  type EvaluationStrategy,
  IndividualStrategy,
  type ParentEvaluationContext,
} from '@neat-evolution/evaluation-strategy'
import {
  type AnyErasedAlgorithm,
  createEvaluationTransaction,
  EvaluationAccumulator,
  type Evaluator,
  type FitnessData,
  type GenomeEntries,
  type GenomeEntry,
} from '@neat-evolution/evaluator'
import type { StatsRecorder } from '@neat-evolution/stats'
import type { RNG } from '@neat-evolution/utils'
import { Dispatcher } from '@neat-evolution/worker-actions'
import { WorkerPool } from '@neat-evolution/worker-pool'

import {
  type EvaluateGenomeResult,
  type EvaluateGroupResult,
  type EvaluateIndependentBatchResult,
  initEvaluator,
  initGenomeFactory as initGenomeFactoryAction,
  type RecordStatsPayload,
  recordStats,
  requestEvaluateGenome,
  requestEvaluateGroup,
  requestEvaluateIndependentBatch,
  terminate as terminateAction,
} from './actions.js'
import type { WorkerEvaluatorOptions } from './WorkerEvaluatorOptions.js'

export class WorkerEvaluator<EFO = unknown> implements Evaluator<EFO> {
  public readonly algorithm: AnyErasedAlgorithm
  public readonly algorithmPathname: string
  public readonly enableAsync = true

  public readonly environment: Environment<EFO>

  public readonly taskCount: number
  public readonly threadCount: number
  public readonly createEnvironmentPathname: string
  public readonly createExecutorPathname: string
  public readonly executorCacheMaxSize: number
  public readonly hydrateEnvironmentOptions: Record<string, string> | undefined
  public readonly environmentRuntimeData: Record<string, unknown> | undefined
  public readonly initPromise: Promise<void>

  private readonly pool: WorkerPool
  private readonly dispatcher: Dispatcher

  private readonly telemetryByGenome = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()
  private readonly stats: StatsRecorder | undefined

  /**
   * Base evaluation context — everything except rng, which is merged per-evaluate call.
   */
  private readonly dispatcherEvaluationContext: Pick<
    ParentEvaluationContext,
    | 'send'
    | 'call'
    | 'broadcast'
    | 'addMessageHandler'
    | 'removeMessageHandler'
    | 'stats'
  >

  /**
   * Evaluation strategy determining how genomes are evaluated
   * Defaults to IndividualStrategy for backward compatibility
   */
  private readonly strategy: EvaluationStrategy

  constructor(
    algorithm: AnyErasedAlgorithm,
    environment: Environment<EFO>,
    options: WorkerEvaluatorOptions
  ) {
    this.algorithm = algorithm
    this.algorithmPathname = options.algorithmPathname ?? algorithm.pathname
    this.environment = environment

    this.taskCount = options.taskCount
    this.threadCount = options.threadCount
    this.createExecutorPathname = options.createExecutorPathname
    this.createEnvironmentPathname = options.createEnvironmentPathname
    this.executorCacheMaxSize = options.executorCacheMaxSize ?? 0
    this.hydrateEnvironmentOptions = options.hydrateEnvironmentOptions
    this.environmentRuntimeData = options.environmentRuntimeData
    this.stats = options.stats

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
    })

    this.dispatcher = new Dispatcher(this.pool)

    this.initPromise = this.initWorkers()

    // Create base evaluation context — rng is merged per-evaluate call
    this.dispatcherEvaluationContext = {
      send: (
        message: import('@neat-evolution/worker-actions').WorkerMessage
      ) => {
        void this.dispatcher.send(message)
      },
      call: this.dispatcher.call.bind(this.dispatcher),
      broadcast: this.dispatcher.broadcast.bind(this.dispatcher),
      addMessageHandler: this.dispatcher.addMessageHandler.bind(
        this.dispatcher
      ),
      removeMessageHandler: this.dispatcher.removeMessageHandler.bind(
        this.dispatcher
      ),
      ...(this.stats != null ? { stats: this.stats } : {}),
    }

    // Initialize strategy with default if not provided
    this.strategy = options.strategy ?? new IndividualStrategy()
  }

  async initWorkers() {
    // Wait for workers to be ready before sending init messages
    await this.pool.ready()

    const data: import('./actions.js').InitPayload = {
      algorithmPathname: this.algorithmPathname,
      createExecutorPathname: this.createExecutorPathname,
      createEnvironmentPathname: this.createEnvironmentPathname,
      environmentData: this.environment.toFactoryOptions(),
      executorCacheMaxSize: this.executorCacheMaxSize,
      ...(this.hydrateEnvironmentOptions
        ? { hydrateEnvironmentOptions: this.hydrateEnvironmentOptions }
        : {}),
      ...(this.environmentRuntimeData
        ? { environmentRuntimeData: this.environmentRuntimeData }
        : {}),
    }

    // Serialize stats config and register handler for worker stats messages
    if (this.stats != null) {
      const statsConfig = this.stats.toJSON()
      if (statsConfig.wantedMetrics.length > 0) {
        data.statsConfig = statsConfig
        const stats = this.stats
        this.dispatcher.addMessageHandler(recordStats, (message) => {
          const payload = message.payload as RecordStatsPayload
          stats.record(payload.metric, payload.value)
        })
      }
    }

    await this.dispatcher.broadcast(initEvaluator(data))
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
      })
    )
  }

  async terminate() {
    await this.initPromise
    await this.dispatcher.broadcast(terminateAction(null))
    await this.pool.terminate()
  }

  evaluate(genomeEntries: GenomeEntries, rng: RNG) {
    const entries = Array.from(genomeEntries)
    const accumulator = new EvaluationAccumulator(
      this.algorithm,
      entries,
      this.telemetryByGenome
    )
    const context = this.createEvaluationContext(accumulator, rng)
    const strategy = this.strategy
    const initPromise = this.initPromise

    return createEvaluationTransaction({
      async *results(): AsyncIterable<FitnessData> {
        await initPromise
        yield* strategy.evaluate(context, entries)
      },
      onCommit: () => accumulator.commit(),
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
    rng: RNG
  ): ParentEvaluationContext {
    return {
      evaluateIndependent: async (entry, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const outcome = await this.evaluateGenomeEntry(entry, seed)
        return this.stageOne(accumulator, entry, outcome, evaluationIndex)
      },
      evaluateIndependentBatch: async (entries, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const result =
          await this.dispatcher.call<EvaluateIndependentBatchResult>(
            requestEvaluateIndependentBatch({
              genomeOptions: entries.map(([, , genome]) =>
                genome.toFactoryOptions()
              ),
              seed,
            })
          )
        return accumulator.stage(entries, result.outcomes, evaluationIndex)
      },
      evaluateGroup: async (entries, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const result = await this.dispatcher.call<EvaluateGroupResult>(
          requestEvaluateGroup({
            genomeOptions: entries.map(([, , genome]) =>
              genome.toFactoryOptions()
            ),
            seed,
          })
        )
        return accumulator.stage(entries, result.outcomes, evaluationIndex)
      },
      ...this.dispatcherEvaluationContext,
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
      })
    )

    return result.outcome
  }
}
