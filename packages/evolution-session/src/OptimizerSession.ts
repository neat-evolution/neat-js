import {
  type Algorithm,
  type AlgorithmContext,
  type AnyGenome,
  type FitnessData,
  type GenomeEntry,
  type GenomeTypeOf,
  type LinkKey,
  toFitnessData,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type {
  ContinuousOptimizer,
  OptimizerState,
} from '@neat-evolution/evolution-optimizer'
import type { MetricSink } from '@neat-evolution/telemetry'
import { createRNG } from '@neat-evolution/utils'
import { WorkerEvaluator } from '@neat-evolution/worker-evaluator'
import {
  type AppWorker,
  createInlineWorker,
  Dispatcher,
  hardwareConcurrency,
} from '@neat-evolution/worker-runtime'

import { type Champion, loadGenome, saveGenome } from './champion.ts'
import { SharedWorkers } from './SharedWorkers.ts'
import { registerWorker, startWorker } from './startWorker.ts'

/** How mirror candidate pairs `(2i, 2i+1)` share randomness when no custom schedule is given. */
export type MirrorPairMode = 'group' | 'independent'

/**
 * Extracts a champion's link weights in deterministic ascending `LinkKey` order.
 *
 * Pass `weights` as `initialMean` to any `ContinuousOptimizer` from
 * `@neat-evolution/evolution-optimizer` with `dim: weights.length`.
 */
export function extractChampionWeights<Ctx extends AlgorithmContext>(
  algorithm: Algorithm<Ctx>,
  champion: Champion
): { linkKeys: LinkKey[]; weights: Float64Array } {
  if (champion.algorithm !== algorithm.id) {
    throw new Error(
      `This champion was made by ${champion.algorithm}, not by ${algorithm.id}`
    )
  }
  const genome = loadGenome(algorithm, champion.genome)
  const linkKeys = Array.from(genome.links.keys()).sort((a, b) => a - b)
  const weights = new Float64Array(linkKeys.length)
  for (let i = 0; i < linkKeys.length; i++) {
    const key = linkKeys[i]
    const link = key !== undefined ? genome.links.get(key) : undefined
    if (link === undefined) {
      throw new Error(`Missing link ${String(key)} in champion genome`)
    }
    weights[i] = link.weight
  }
  return { linkKeys, weights }
}

function applyWeightsToGenome<Ctx extends AlgorithmContext>(
  baseGenome: GenomeTypeOf<Ctx>,
  linkKeys: readonly LinkKey[],
  weights: ArrayLike<number>
): GenomeTypeOf<Ctx> {
  if (weights.length !== linkKeys.length) {
    throw new Error(
      `Weight vector length ${weights.length} does not match genome link count ${linkKeys.length}`
    )
  }
  const cloned = baseGenome.clone()
  for (let i = 0; i < linkKeys.length; i++) {
    const key = linkKeys[i]
    const weight = weights[i]
    const link = key !== undefined ? cloned.links.get(key) : undefined
    if (link === undefined || weight === undefined) {
      throw new Error(`Missing link or weight at index ${i}`)
    }
    link.weight = weight
    if (link.recurrent !== true && 'connections' in cloned) {
      const connections = (
        cloned as {
          connections?: {
            hasConnection?: (from: number, to: number) => boolean
            setEdge?: (from: number, to: number, edge: number) => void
          }
        }
      ).connections
      if (connections?.hasConnection?.(link.from, link.to) === true) {
        connections.setEdge?.(link.from, link.to, weight)
      }
    }
  }
  return cloned
}

/**
 * Evaluation schedule that keeps mirror pairs `(2i, 2i+1)` together with the same seed
 * (Common Random Numbers) while fanning all pairs concurrently across workers.
 *
 * - `'independent'` (default): dispatches each pair via `evaluateIndependentBatch([a, b], pairSeed)`,
 *   so both candidates share the same seed on the same worker without colliding in one world.
 * - `'group'`: dispatches each pair via `evaluateGroup([a, b], pairSeed)`,
 *   so both candidates share the exact same world call.
 */
export function createMirrorPairSchedule(
  mode: MirrorPairMode = 'independent'
): EvaluationSchedule {
  return {
    async *evaluate(context, genomeEntries): AsyncIterable<FitnessData> {
      const entries = Array.from(genomeEntries)
      const pairTasks: Array<Promise<FitnessData[]>> = []

      for (let i = 0; i < entries.length; i += 2) {
        const first = entries[i]
        if (first === undefined) continue
        const second = entries[i + 1]
        const pairEntries: GenomeEntry[] =
          second !== undefined ? [first, second] : [first]
        const pairIndex = i / 2
        const pairSeed = context.rng.derive(`pair:${pairIndex}`).toSeed()

        const task = (
          mode === 'group'
            ? context.evaluateGroup(pairEntries, pairSeed)
            : context.evaluateIndependentBatch(pairEntries, pairSeed)
        ).then((results) => results.map(toFitnessData))
        pairTasks.push(task)
      }

      const batches = await Promise.all(pairTasks)
      for (const batch of batches) {
        for (const item of batch) {
          yield item
        }
      }
    },
  }
}

export interface OptimizerSessionOptions<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  algorithm: Algorithm<Ctx>
  /** The task. With workers, only its factory options are sent to them. */
  environment: Environment
  /** Base champion whose topology defines the weight vector layout. */
  champion: Champion
  /** Continuous optimizer instance (e.g. `new SNES(...)` or `fromState(saved)`). */
  optimizer: ContinuousOptimizer
  /** Workers shared with other sessions, instead of `createWorker` and `threads`. */
  workers?: SharedWorkers
  /** Starts one worker whose file calls `serveWorker`. Omit for single-thread inline execution. */
  createWorker?: () => AppWorker
  /** How many workers to start when `createWorker` is provided. */
  threads?: number
  /**
   * Custom evaluation schedule. When omitted, mirror pairs `(2i, 2i+1)` are kept together
   * using `createMirrorPairSchedule(mirrorMode)`.
   */
  schedule?: EvaluationSchedule
  /**
   * How mirror pairs `(2i, 2i+1)` are evaluated when no custom `schedule` is provided.
   * Defaults to `'independent'`.
   */
  mirrorMode?: MirrorPairMode
  /** Deterministic seed for sampling candidates and pairing evaluation seeds. */
  seed?: string
  /** Receives metrics recorded by workers. */
  telemetry?: MetricSink
}

export interface OptimizerStepOptions {
  /** Optional override seed for this step. */
  seed?: string
}

export interface OptimizerStepResult {
  /** Optimizer step count after `tell()`. */
  step: number
  /** Fitness scores aligned with the candidates returned by `ask()`. */
  fitnesses: number[]
  /** Best fitness score seen by the optimizer across all steps so far. */
  bestFitness: number
  /** Updated champion with the optimizer's best weights applied. */
  champion: Champion
  /** JSON-safe optimizer snapshot (preserves e.g. `SNES` per-weight `sigma`). */
  optimizerState: OptimizerState
  /** Wall-clock time spent in this step, in milliseconds. */
  elapsedMs: number
}

export interface OptimizerRunOptions {
  /** Number of optimizer `ask()` / evaluate / `tell()` steps to execute. */
  steps: number
  /** Number of candidate genomes sampled per step. */
  batchSize: number
  /** Optional callback invoked after each step. */
  onStep?: (result: OptimizerStepResult) => void | Promise<void>
}

/**
 * Fans continuous-optimizer candidate genomes across workers using the same `serveWorker`
 * worker files as `EvolutionSession`.
 *
 * Mirror pairs `(2i, 2i+1)` stay together with a shared seed for Common Random Numbers by
 * default, and `optimizerState` preserves adapted optimizer internals (such as `SNES`
 * per-weight `sigma`) across sessions and lessons.
 */
export class OptimizerSession<Ctx extends AlgorithmContext = AlgorithmContext> {
  private readonly options: OptimizerSessionOptions<Ctx>
  private readonly baseChampion: Champion
  private readonly baseGenome: GenomeTypeOf<Ctx>
  private readonly linkKeys: LinkKey[]
  private readonly optimizer: ContinuousOptimizer
  private readonly seed: string
  private readonly schedule: EvaluationSchedule

  private dispatcher: Dispatcher | undefined
  private evaluator: WorkerEvaluator | undefined
  private closed = false
  private currentChampion: Champion

  constructor(options: OptimizerSessionOptions<Ctx>) {
    if (options.workers != null && options.createWorker != null) {
      throw new Error('Give a session either `workers` or `createWorker`')
    }
    if (options.champion.algorithm !== options.algorithm.id) {
      throw new Error(
        `This champion was made by ${options.champion.algorithm}, not by ${options.algorithm.id}`
      )
    }

    const baseGenome = loadGenome(options.algorithm, options.champion.genome)
    const linkKeys = Array.from(baseGenome.links.keys()).sort((a, b) => a - b)

    if (options.optimizer.mean.length !== linkKeys.length) {
      throw new Error(
        `Optimizer dimension ${options.optimizer.mean.length} does not match champion link count ${linkKeys.length}`
      )
    }

    this.options = options
    this.baseChampion = options.champion
    this.baseGenome = baseGenome
    this.linkKeys = linkKeys
    this.optimizer = options.optimizer
    this.seed = options.seed ?? createRNG().toSeed()
    this.schedule =
      options.schedule ??
      createMirrorPairSchedule(options.mirrorMode ?? 'independent')
    this.currentChampion = options.champion
  }

  /** Latest champion with `optimizer.best` weights applied (or the base champion before the first step). */
  get champion(): Champion {
    return this.currentChampion
  }

  /** JSON-safe snapshot of the continuous optimizer state. */
  get optimizerState(): OptimizerState {
    return structuredClone(this.optimizer.toState())
  }

  /** Runs a single optimizer `ask()` -> worker evaluation -> `tell()` step. */
  async step(
    batchSize: number,
    stepOptions?: OptimizerStepOptions
  ): Promise<OptimizerStepResult> {
    if (this.closed) {
      throw new Error('This optimizer session is already closed')
    }
    const startedAt = performance.now()
    const evaluator = this.ensureEvaluator()
    const stepIndex = this.optimizer.step
    const stepRng = createRNG(stepOptions?.seed ?? this.seed).derive(
      `step:${stepIndex}`
    )

    const candidates = this.optimizer.ask(batchSize, stepRng.derive('ask'))
    const entries: GenomeEntry<AnyGenome>[] = candidates.map(
      (weights, index) => [
        0,
        index,
        applyWeightsToGenome(
          this.baseGenome,
          this.linkKeys,
          weights
        ) as unknown as AnyGenome,
      ]
    )

    const transaction = evaluator.evaluate(entries, stepRng.derive('evaluate'))
    const fitnesses: number[] = new Array<number>(candidates.length).fill(
      Number.NaN
    )

    try {
      for await (const [, organismIndex, fitness] of transaction) {
        if (organismIndex < 0 || organismIndex >= candidates.length) {
          throw new Error(
            `Unknown optimizer candidate index ${String(organismIndex)}`
          )
        }
        fitnesses[organismIndex] = fitness
      }
      for (let i = 0; i < fitnesses.length; i++) {
        const value = fitnesses[i]
        if (value === undefined || !Number.isFinite(value)) {
          throw new Error(
            `Missing or non-finite fitness for optimizer candidate ${i}`
          )
        }
      }
      transaction.commit()
    } catch (error) {
      transaction.abort()
      throw error
    }

    this.optimizer.tell(fitnesses)

    if (Number.isFinite(this.optimizer.bestFitness)) {
      const bestGenome = applyWeightsToGenome(
        this.baseGenome,
        this.linkKeys,
        this.optimizer.best
      )
      this.currentChampion = {
        algorithm: this.options.algorithm.id,
        generation: this.baseChampion.generation + this.optimizer.step,
        fitness: this.optimizer.bestFitness,
        genome: saveGenome(bestGenome),
      }
    }

    return {
      step: this.optimizer.step,
      fitnesses,
      bestFitness: this.optimizer.bestFitness,
      champion: this.currentChampion,
      optimizerState: this.optimizerState,
      elapsedMs: performance.now() - startedAt,
    }
  }

  /** Runs multiple optimizer steps sequentially and returns the last step result. */
  async run(options: OptimizerRunOptions): Promise<OptimizerStepResult> {
    if (!Number.isInteger(options.steps) || options.steps < 1) {
      throw new Error(
        `steps must be a positive integer, got ${String(options.steps)}`
      )
    }
    let last: OptimizerStepResult | undefined
    for (let i = 0; i < options.steps; i++) {
      last = await this.step(options.batchSize)
      await options.onStep?.(last)
    }
    if (last === undefined) {
      throw new Error('No optimizer steps were executed')
    }
    return last
  }

  /**
   * Releases workers used by this session. Shared workers are left running for other sessions;
   * owned workers are terminated.
   */
  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    const dispatcher = this.dispatcher
    this.dispatcher = undefined
    this.evaluator = undefined
    if (dispatcher === undefined) return
    if (this.options.workers != null) {
      await dispatcher.leave()
    } else {
      await dispatcher.terminate()
    }
  }

  private ensureEvaluator(): WorkerEvaluator {
    if (this.evaluator !== undefined) return this.evaluator

    const { algorithm, environment, workers, createWorker, telemetry } =
      this.options
    const pool =
      workers ??
      (createWorker != null
        ? new SharedWorkers({
            createWorker,
            threads:
              this.options.threads ?? Math.max(1, hardwareConcurrency - 1),
          })
        : new SharedWorkers({
            createWorker: () =>
              createInlineWorker((handler) => {
                registerWorker(handler, [algorithm], () => environment)
                handler.ready()
              }),
            threads: 1,
          }))

    const dispatcher = new Dispatcher(pool.pool)
    dispatcher.startWith(
      startWorker({
        algorithm: algorithm.id,
        environment: environment.toFactoryOptions(),
        config: this.baseGenome.config.toJSON(),
        genomeOptions: this.baseGenome.genomeOptions,
        initConfig: this.baseGenome.initConfig,
        ...(telemetry != null ? { metrics: telemetry.toJSON() } : {}),
      })
    )

    this.dispatcher = dispatcher
    this.evaluator = new WorkerEvaluator(environment, {
      dispatcher,
      schedule: this.schedule,
      ...(telemetry != null ? { telemetry } : {}),
    })
    return this.evaluator
  }
}

/** Convenience helper to run a single worker-fanned optimizer step and release the dispatcher. */
export async function evaluateOptimizerStep<
  Ctx extends AlgorithmContext = AlgorithmContext,
>(
  options: OptimizerSessionOptions<Ctx> & { batchSize: number }
): Promise<OptimizerStepResult> {
  const { batchSize, ...sessionOptions } = options
  const session = new OptimizerSession(sessionOptions)
  try {
    return await session.step(batchSize)
  } finally {
    await session.close()
  }
}
