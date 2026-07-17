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
  private readonly callOptions: CallOptions
  private readonly shutdownTimeoutMs: number | undefined
  private readonly signal: AbortSignal | undefined
  private readonly abortHandler: (() => void) | undefined
  private terminatePromise: Promise<void> | undefined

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

    // Create base evaluation context — rng is merged per-evaluate call
    this.dispatcherEvaluationContext = {
      send: (
        message: import('@neat-evolution/worker-runtime').WorkerMessage
      ) => {
        void this.dispatcher
          .send(message, this.callOptions)
          .catch(() => undefined)
      },
      call: async (message, callOptions) => {
        return await this.dispatcher.call(message, {
          ...this.callOptions,
          ...callOptions,
        })
      },
      broadcast: async (message, callOptions) => {
        return await this.dispatcher.broadcast(message, {
          ...this.callOptions,
          ...callOptions,
        })
      },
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
      parallelism: this.threadCount,
      evaluateIndependent: async (entry, seed) => {
        const evaluationIndex = accumulator.beginEvaluation()
        const outcome = await this.evaluateGenomeEntry(entry, seed)
        return this.stageOne(accumulator, entry, outcome, evaluationIndex)
      },
      evaluateIndependentBatch: async (entries, seeds) => {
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
      }),
      this.callOptions
    )

    return result.outcome
  }
}
