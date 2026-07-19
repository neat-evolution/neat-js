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
import type { EnvironmentRuntimeOptions } from '@neat-evolution/evaluation-runtime'
import {
  type EvaluationSchedulerContext,
  IndependentEvaluationSchedule,
} from '@neat-evolution/evaluation-schedule'
import type { ExecutorFactory, StaticExecutor } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { createBoundContext } from './createBoundContext.js'
import { EvaluationAccumulator } from './EvaluationAccumulator.js'
import { createEvaluationTransaction } from './EvaluationTransaction.js'
import type { Evaluator } from './Evaluator.js'
import type { EvaluatorFactoryOptions } from './EvaluatorFactoryOptions.js'
import type { GenomeEntries, GenomeEntry } from './GenomeEntries.js'
import type { RuntimeConfig } from './RuntimeConfig.js'
import type { AnyAlgorithm } from './types.js'

const DEFAULT_EXECUTOR_MODULE_SPECIFIER = '@neat-evolution/executor'

/** Supported in-process evaluator with the same transaction contract as workers. */
export class LocalEvaluator<EFO> implements Evaluator<EFO> {
  public readonly algorithm: AnyAlgorithm
  public readonly enableAsync = true
  public environment: Environment<EFO>

  private executorFactory: ExecutorFactory | undefined
  private readonly runtimeConfig: RuntimeConfig | undefined
  private readonly schedule: NonNullable<EvaluatorFactoryOptions['schedule']>
  private readonly telemetry?: MetricSink
  private readonly telemetryByGenome = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()

  constructor(
    algorithm: AnyAlgorithm,
    environment: Environment<EFO>,
    options: EvaluatorFactoryOptions = {}
  ) {
    this.algorithm = algorithm
    this.environment = environment
    this.runtimeConfig = options.runtimeConfig
    this.schedule = options.schedule ?? new IndependentEvaluationSchedule()
    if (options.telemetry != null) this.telemetry = options.telemetry
  }

  async initGenomeFactory<CD extends ConfigData>(
    _configData?: CD,
    _genomeOptions?: GenomeOptions,
    _initConfig?: InitConfig
  ): Promise<void> {
    const moduleSpecifier =
      this.runtimeConfig?.executorModuleSpecifier ??
      DEFAULT_EXECUTOR_MODULE_SPECIFIER
    const mod = await import(/* @vite-ignore */ moduleSpecifier)
    if (typeof mod.createExecutor !== 'function') {
      throw new Error(`${moduleSpecifier} must export createExecutor`)
    }
    this.executorFactory = mod.createExecutor as ExecutorFactory

    const runtimeData = this.runtimeConfig?.runtimeData
    const runtimeModuleSpecifiers = this.runtimeConfig?.runtimeModuleSpecifiers
    if (runtimeData == null && runtimeModuleSpecifiers == null) return

    const taskModuleSpecifier = this.runtimeConfig?.taskModuleSpecifier
    if (taskModuleSpecifier == null || taskModuleSpecifier.length === 0) {
      throw new Error(
        'runtimeConfig.taskModuleSpecifier is required for local runtime hydration'
      )
    }

    const runtimeOptions: EnvironmentRuntimeOptions = {}
    if (runtimeData != null) Object.assign(runtimeOptions, runtimeData)
    if (runtimeModuleSpecifiers != null) {
      for (const [field, runtimeModuleSpecifier] of Object.entries(
        runtimeModuleSpecifiers
      )) {
        const hydratedModule = await import(
          /* @vite-ignore */ runtimeModuleSpecifier
        )
        const hydratedValue = hydratedModule.default ?? hydratedModule[field]
        if (hydratedValue == null) {
          throw new Error(
            `${runtimeModuleSpecifier} must export default or ${field}`
          )
        }
        runtimeOptions[field] = hydratedValue
      }
    }

    const taskModule = await import(/* @vite-ignore */ taskModuleSpecifier)
    if (typeof taskModule.createEnvironment !== 'function') {
      throw new Error(`${taskModuleSpecifier} must export createEnvironment`)
    }
    this.environment = taskModule.createEnvironment(
      this.environment.toFactoryOptions(),
      runtimeOptions
    ) as Environment<EFO>
  }

  getTelemetry(
    genome: AnyGenome
  ): readonly EvaluationTelemetryRecord[] | undefined {
    return this.telemetryByGenome.get(genome)
  }

  evaluate(genomeEntries: GenomeEntries, rng: RNG) {
    const entries = Array.from(genomeEntries)
    const accumulator = new EvaluationAccumulator(
      this.algorithm,
      entries,
      this.telemetryByGenome
    )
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
        const outcome = await this.evaluateIndependent(entry, seed)
        return this.stageOne(accumulator, entry, outcome, evaluationIndex)
      },
      evaluateIndependentBatch: async (entries, seeds) => {
        const evaluationIndexes = entries.map(() =>
          accumulator.beginEvaluation()
        )
        const outcomes = await this.evaluateIndependentBatch(entries, seeds)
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
        const outcomes = await this.evaluateGroup(entries, seed)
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

  private createExecutors(entries: readonly GenomeEntry[]): StaticExecutor[] {
    const executorFactory = this.executorFactory
    if (executorFactory == null) {
      throw new Error(
        'LocalEvaluator not initialized; call initGenomeFactory()'
      )
    }
    return entries.map(([, , genome]) =>
      executorFactory(this.algorithm.createPhenotype(genome))
    )
  }

  private async evaluateIndependent(
    entry: GenomeEntry,
    seed?: string
  ): Promise<EvaluationOutcome> {
    const [executor] = this.createExecutors([entry])
    if (executor == null) throw new Error('Failed to create executor')
    const context = createBoundContext({
      telemetry: this.telemetry,
      rng: createRNG(seed),
    })
    context.executorMap.set(executor, 0)
    const fitness = this.environment.isAsync
      ? await this.environment.evaluateAsync(executor, context)
      : this.environment.evaluate(executor, context)
    const outcomes = await context.finalize([fitness])
    const outcome = outcomes[0]
    if (outcome == null) throw new Error('Missing independent outcome')
    return outcome
  }

  private async evaluateGroup(
    entries: readonly GenomeEntry[],
    seed?: string
  ): Promise<EvaluationOutcome[]> {
    const executors = this.createExecutors(entries)
    const context = createBoundContext({
      telemetry: this.telemetry,
      rng: createRNG(seed),
    })
    executors.forEach((executor, index) => {
      context.executorMap.set(executor, index)
    })

    let fitnessScores: number[]
    if (this.environment.isAsync) {
      if (this.environment.evaluateGroupAsync == null) {
        throw new Error('evaluateGroupAsync not implemented on environment')
      }
      fitnessScores = await this.environment.evaluateGroupAsync(
        executors,
        context
      )
    } else {
      if (this.environment.evaluateGroup == null) {
        throw new Error('evaluateGroup not implemented on environment')
      }
      fitnessScores = this.environment.evaluateGroup(executors, context)
    }
    return await context.finalize(fitnessScores)
  }

  private async evaluateIndependentBatch(
    entries: readonly GenomeEntry[],
    seeds?: string | readonly (string | undefined)[]
  ): Promise<EvaluationOutcome[]> {
    const explicitSeeds =
      typeof seeds === 'string' || seeds == null ? undefined : seeds
    if (explicitSeeds != null && explicitSeeds.length !== entries.length) {
      throw new Error(
        `Expected ${entries.length} independent seeds, received ${explicitSeeds.length}`
      )
    }
    const executors = this.createExecutors(entries)
    const contexts = executors.map((executor, index) => {
      const context = createBoundContext({
        telemetry: this.telemetry,
        rng: createRNG(
          explicitSeeds == null
            ? `${typeof seeds === 'string' ? seeds : ''}:independent:${index}`
            : explicitSeeds[index]
        ),
      })
      context.executorMap.set(executor, 0)
      return context
    })

    let fitnessScores: number[]
    if (this.environment.isAsync) {
      fitnessScores =
        this.environment.evaluateBatchAsync != null
          ? await this.environment.evaluateBatchAsync(executors, contexts)
          : await Promise.all(
              executors.map((executor, index) =>
                this.environment.evaluateAsync(executor, contexts[index])
              )
            )
    } else {
      fitnessScores =
        this.environment.evaluateBatch != null
          ? this.environment.evaluateBatch(executors, contexts)
          : executors.map((executor, index) =>
              this.environment.evaluate(executor, contexts[index])
            )
    }
    if (fitnessScores.length !== executors.length) {
      throw new Error(
        `Expected ${executors.length} independent fitness scores, received ${fitnessScores.length}`
      )
    }
    return await Promise.all(
      contexts.map(async (context, index) => {
        const fitness = fitnessScores[index]
        if (fitness === undefined) {
          throw new Error(`Missing independent fitness at index ${index}`)
        }
        const outcome = (await context.finalize([fitness]))[0]
        if (outcome == null) {
          throw new Error(`Missing independent outcome at index ${index}`)
        }
        return outcome
      })
    )
  }
}
