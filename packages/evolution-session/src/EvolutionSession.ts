import type {
  Algorithm,
  AlgorithmContext,
  AnyGenome,
  ConfigFactoryOptionsOf,
  GenomeOptionsOf,
  GenomeTypeOf,
} from '@neat-evolution/core'
import type {
  Environment,
  EnvironmentSubstrate,
  SubstratePoint,
} from '@neat-evolution/environment'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import {
  defaultPopulationOptions,
  type EvolutionPolicy,
  type PolicyGenerationContext,
  type Population,
  type PopulationCreator,
  type PopulationOptions,
} from '@neat-evolution/evolution'
import type { MetricSink } from '@neat-evolution/telemetry'
import { createRNG } from '@neat-evolution/utils'
import { WorkerEvaluator } from '@neat-evolution/worker-evaluator'
import { WorkerReproducer } from '@neat-evolution/worker-reproducer'
import {
  type AppWorker,
  createInlineWorker,
  Dispatcher,
  hardwareConcurrency,
} from '@neat-evolution/worker-runtime'

import {
  type Champion,
  loadGenome,
  type SavedGenome,
  saveGenome,
} from './champion.ts'
import {
  CHECKPOINT_VERSION,
  type EvolutionCheckpoint,
  type IgnoredCheckpoint,
  readCheckpoint,
  sealCheckpoint,
} from './checkpoint.ts'
import { nextTask } from './nextTask.ts'
import { SharedWorkers } from './SharedWorkers.ts'
import { registerWorker, startWorker } from './startWorker.ts'

/** An algorithm that a session can run, such as `NEATAlgorithm`. */
export type EvolutionAlgorithm<
  Ctx extends AlgorithmContext = AlgorithmContext,
> = Algorithm<Ctx> & PopulationCreator<Ctx>

/** What `onGeneration` receives when a generation has been scored. */
export interface Generation {
  /** Counts from 1. */
  number: number
  /** The best network of this generation. */
  champion: Champion
  /** The best network of the whole run. */
  best: Champion
  /** How many species are alive. */
  species: number
  /** Time since `evolve()` was called. */
  elapsedMs: number
}

export interface EvolutionSessionOptions<
  Ctx extends AlgorithmContext = AlgorithmContext,
> {
  algorithm: EvolutionAlgorithm<Ctx>
  /** The task. With workers, only its description and factory options are used here. */
  environment: Environment
  /**
   * Starts one worker whose file calls `serveWorker`:
   * `() => new Worker(new URL('./train.worker.ts', import.meta.url), { type: 'module' })`.
   * In Node, `resourceLimits` saves much memory: see the README. Without `createWorker`, everything runs
   * in this thread.
   */
  createWorker?: () => AppWorker
  /** How many workers to use. One less than the machine has cores by default. */
  threads?: number
  /** Workers that other sessions use too, instead of `createWorker` and `threads`. */
  workers?: SharedWorkers
  /** Which genomes are scored together. Each one alone by default. */
  schedule?: EvaluationSchedule
  /** Settings for mutation, merged over the algorithm's defaults: `{ neat: { … } }`. */
  config?: ConfigFactoryOptionsOf<Ctx>
  /** Settings for genomes and networks, merged over the algorithm's defaults. */
  genomeOptions?: Partial<GenomeOptionsOf<Ctx>>
  /** Settings for the population, merged over `defaultPopulationOptions`. */
  population?: Partial<PopulationOptions>
  /** Runs with the same seed and settings give the same networks. */
  seed?: string
  /** Receives the metrics that the environment and the schedule record. */
  telemetry?: MetricSink
  /** Optional composable evolution policies invoked once per generation. */
  policies?: readonly EvolutionPolicy<GenomeTypeOf<Ctx>>[]
  /**
   * What `session.checkpoint` returned earlier, or anything else that was in storage. Its settings
   * and seed replace the ones given here. When it cannot be used, the run starts fresh and
   * `ignoredCheckpoint` says why.
   */
  checkpoint?: unknown
  /** Called after each generation. The next one starts when it is done. */
  onGeneration?: (generation: Generation) => void | Promise<void>
}

/** Limits for one call of `evolve()`. It stops at the first one it reaches. */
export interface EvolveLimits {
  /** How many more generations to run. */
  generations?: number
  /** Start no new generation after this many seconds. */
  secondsLimit?: number
  /** Stop when the best network is this many generations old. */
  patience?: number
}

/** Why `evolve()` came to its end. */
export type StopReason = 'finished' | 'stopped' | 'time' | 'patience'

type FinishedGeneration = Omit<EvolutionCheckpoint, 'checksum'>

/** One run of an evolution, from the first population to a champion. */
export class EvolutionSession<Ctx extends AlgorithmContext = AlgorithmContext> {
  /** Why the given checkpoint was not used. `undefined` when it was, or when there was none. */
  public readonly ignoredCheckpoint: IgnoredCheckpoint | undefined
  /** The option with this name. It can be replaced. */
  public onGeneration: EvolutionSessionOptions['onGeneration']

  private readonly options: EvolutionSessionOptions<Ctx>
  private readonly seed: string
  private readonly firstSchedule: unknown
  private last: FinishedGeneration | undefined
  private sealed: EvolutionCheckpoint | undefined
  private live: Population<Ctx> | undefined
  private reproducer: WorkerReproducer<Ctx> | undefined
  private running: Promise<StopReason> | undefined
  private stopping = false
  /** `onGeneration` is running. */
  private reporting = false
  /** Gives the workers back, or ends them when no other session has them. */
  private endWorkers: (() => Promise<void>) | undefined

  constructor(options: EvolutionSessionOptions<Ctx>) {
    const { algorithm, environment, schedule } = options
    if (options.workers != null && options.createWorker != null) {
      throw new Error('Give a session either `workers` or `createWorker`')
    }
    this.options = options
    this.onGeneration = options.onGeneration
    const read = readCheckpoint(
      options.checkpoint,
      algorithm.id,
      environment.description
    )
    if (read != null && 'reason' in read) {
      this.ignoredCheckpoint = read
      if (read.reason === 'algorithm') {
        // Old saves are normal. This one is more likely a mistake in the app.
        console.warn(`EvolutionSession starts fresh. ${read.message}`)
      }
    } else if (read != null) {
      this.last = read
      this.sealed = read
    }
    this.seed = this.last?.seed ?? options.seed ?? createRNG().toSeed()
    this.firstSchedule = this.saveSchedule(schedule)
  }

  /**
   * The last finished generation, as plain data to store anywhere. `undefined` before the first
   * one. It can also be read while the next generation runs.
   */
  get checkpoint(): EvolutionCheckpoint | undefined {
    if (this.last != null) this.sealed ??= sealCheckpoint(this.last)
    return this.sealed
  }

  /** The living population while `evolve()` runs, for tools that look inside. */
  get population(): Population<Ctx> | undefined {
    return this.live
  }

  /**
   * Run more generations, from the last finished one. Without a limit it runs until `stop()`.
   * Its own workers live only while this runs, and shared ones forget the run at its end. When
   * something fails, this rejects with the first error, and the checkpoint still has the last finished
   * generation.
   */
  async evolve(limits: EvolveLimits = {}): Promise<StopReason> {
    if (this.running != null) {
      throw new Error('This session is already evolving')
    }
    this.stopping = false
    this.running = this.run(limits)
    try {
      return await this.running
    } finally {
      this.running = undefined
    }
  }

  /**
   * Stop now. The unfinished generation is dropped without a call of `onGeneration`, and `evolve()`
   * can go on from the one before. Resolves when all workers of its own are closed. Shared workers go
   * on for the other sessions.
   */
  async stop(): Promise<void> {
    this.stopping = true
    const closed = this.endWorkers?.().catch(() => undefined)
    // `evolve()` waits for `onGeneration`. When that calls this, waiting for `evolve()` as well
    // would never end.
    await (this.reporting ? closed : this.running?.catch(() => undefined))
  }

  private async run(limits: EvolveLimits): Promise<StopReason> {
    const { generations = Infinity, secondsLimit = Infinity } = limits
    const startedAt = performance.now()
    const elapsedMs = (): number => performance.now() - startedAt
    const { pool } = this.options.workers ?? this.createWorkers()
    const dispatcher = new Dispatcher(pool)
    const endWorkers = async (): Promise<void> =>
      this.options.workers != null ? dispatcher.leave() : dispatcher.terminate()
    this.endWorkers = endWorkers
    try {
      const population = this.createPopulation(dispatcher)
      this.live = population
      for (let done = 0; done < generations; done++) {
        const number = (this.last?.generation ?? 0) + 1
        await this.runGeneration(population, number)
        if (this.stopping) return 'stopped'
        if (this.options.policies != null && this.options.policies.length > 0) {
          this.applyPolicies(population, number)
        }
        const { champion, best } = this.finishGeneration(population, number)
        this.reporting = true
        await this.onGeneration?.({
          number,
          champion,
          best,
          species: population.species.size,
          elapsedMs: elapsedMs(),
        })
        this.reporting = false
        if (this.stopping) return 'stopped'
        if (number - best.generation >= (limits.patience ?? Infinity)) {
          return 'patience'
        }
        if (elapsedMs() >= secondsLimit * 1000) return 'time'
      }
      return 'finished'
    } catch (error) {
      // Without the workers, their calls fail. An error of `onGeneration` is a real one.
      if (this.stopping && !this.reporting) return 'stopped'
      throw error
    } finally {
      this.reporting = false
      this.live = undefined
      this.reproducer = undefined
      this.endWorkers = undefined
      await endWorkers()
    }
  }

  /** Workers for this session alone, or one that runs in this thread. */
  private createWorkers(): SharedWorkers {
    const { algorithm, environment, createWorker, population } = this.options
    if (createWorker == null) {
      return new SharedWorkers({
        createWorker: () =>
          createInlineWorker((handler) => {
            registerWorker(handler, [algorithm], () => environment)
            handler.ready()
          }),
        threads: 1,
      })
    }
    const populationSize =
      this.last?.population.populationOptions.populationSize ??
      population?.populationSize ??
      defaultPopulationOptions.populationSize
    const threads = this.options.threads ?? Math.max(1, hardwareConcurrency - 1)
    return new SharedWorkers({
      createWorker,
      threads: Math.min(threads, populationSize),
    })
  }

  /** The population of the last finished generation, or a new one. */
  private createPopulation(dispatcher: Dispatcher): Population<Ctx> {
    const { algorithm, environment, schedule, telemetry } = this.options
    const saved = structuredClone(this.last?.population)
    const genomeOptions =
      (saved?.genomeOptions as GenomeOptionsOf<Ctx> | undefined) ??
      structuredClone({
        ...algorithm.defaultOptions,
        ...resolveSubstrateGenomeOptions(
          algorithm.id,
          environment.description.substrate,
          this.options.genomeOptions
        ),
      })
    let reproducer: WorkerReproducer<Ctx> | undefined
    const population = algorithm.createPopulation(
      (created) => {
        reproducer = new WorkerReproducer(created, { dispatcher })
        return reproducer
      },
      new WorkerEvaluator(environment, {
        dispatcher,
        ...(schedule != null ? { schedule } : {}),
        ...(telemetry != null ? { telemetry } : {}),
      }),
      (saved?.config as ConfigFactoryOptionsOf<Ctx> | undefined) ??
        this.options.config,
      saved?.populationOptions ?? {
        ...defaultPopulationOptions,
        ...this.options.population,
      },
      genomeOptions,
      saved?.factoryOptions as Parameters<typeof algorithm.createPopulation>[5]
    )
    this.reproducer = reproducer
    this.restoreSchedule(schedule)
    dispatcher.startWith(
      startWorker({
        algorithm: algorithm.id,
        environment: environment.toFactoryOptions(),
        config: population.configProvider.toJSON(),
        genomeOptions: population.genomeOptions,
        initConfig: population.initConfig,
        ...(telemetry != null ? { metrics: telemetry.toJSON() } : {}),
      })
    )
    return population
  }

  /** The labels decide the random numbers. Another label changes every seeded run. */
  private async runGeneration(
    population: Population<Ctx>,
    number: number
  ): Promise<void> {
    const rng = createRNG(this.seed)
    if (number > 1) {
      const generation = rng.derive(`generation:${number - 2}`)
      await population.evolve(generation.derive('reproduction'))
      await population.evaluate(generation.derive('evaluation'))
      return
    }
    await population.start(rng.derive('start'), async () => {
      await nextTask() // This part runs in the page, so let it draw.
      if (this.stopping) throw new Error('Stopped')
    })
    await population.evaluate(rng.derive('initial-evaluation'))
  }

  private applyPolicies(population: Population<Ctx>, number: number): void {
    const policies = this.options.policies
    if (policies == null || policies.length === 0) return

    let hasOnGeneration = false
    let hasAdjustFitness = false
    for (const policy of policies) {
      if (policy.onGeneration !== undefined) hasOnGeneration = true
      if (policy.adjustFitness !== undefined) hasAdjustFitness = true
    }

    if (hasOnGeneration) {
      let count = 0
      let sumLinks = 0
      let sumNodes = 0
      let sumFitness = 0
      let fitnessCount = 0
      let bestFitness = -Infinity
      for (const organism of population.organismValues()) {
        count++
        sumLinks += organism.genome.links.size
        sumNodes += organism.genome.hiddenNodes.size
        if (organism.fitness != null) {
          sumFitness += organism.fitness
          fitnessCount++
          if (organism.fitness > bestFitness) bestFitness = organism.fitness
        }
      }

      const mutationRates = population.configProvider.neat()
      const prevAddLink = mutationRates.addLinkProbability
      const prevAddNode = mutationRates.addNodeProbability
      const prevRemoveLink = mutationRates.removeLinkProbability
      const prevRemoveNode = mutationRates.removeNodeProbability

      const context: PolicyGenerationContext = {
        generation: number,
        meanLinks: count > 0 ? sumLinks / count : 0,
        meanNodes: count > 0 ? sumNodes / count : 0,
        ...(fitnessCount > 0
          ? { meanFitness: sumFitness / fitnessCount, bestFitness }
          : {}),
        mutationRates,
      }

      for (const policy of policies) {
        policy.onGeneration?.(context)
      }

      if (
        mutationRates.addLinkProbability !== prevAddLink ||
        mutationRates.addNodeProbability !== prevAddNode ||
        mutationRates.removeLinkProbability !== prevRemoveLink ||
        mutationRates.removeNodeProbability !== prevRemoveNode
      ) {
        this.reproducer?.setMutationRates({
          addLinkProbability: mutationRates.addLinkProbability,
          addNodeProbability: mutationRates.addNodeProbability,
          removeLinkProbability: mutationRates.removeLinkProbability,
          removeNodeProbability: mutationRates.removeNodeProbability,
        })
      }
    }

    if (hasAdjustFitness) {
      for (const organism of population.organismValues()) {
        let fitness: number | null = organism.fitness
        for (const policy of policies) {
          if (policy.adjustFitness === undefined) continue
          const adjusted = policy.adjustFitness({
            fitness,
            genome: organism.genome,
          })
          if (adjusted !== null) {
            fitness = adjusted
          }
        }
        organism.fitness = fitness
      }
    }
  }

  private finishGeneration(
    population: Population<Ctx>,
    number: number
  ): FinishedGeneration {
    const { algorithm, environment, schedule } = this.options
    const nominated = schedule?.getChampion?.()
    const organism =
      (nominated != null
        ? findOrganismByGenome(population, nominated)
        : null) ?? population.best()
    if (organism?.fitness == null) {
      throw new Error(`Generation ${number} has no scored network`)
    }
    const champion: Champion = {
      algorithm: algorithm.id,
      generation: number,
      fitness: organism.fitness,
      genome: saveGenome(organism.genome),
    }
    const previous = this.last?.best
    const scheduleState = this.saveSchedule(schedule)
    // The genomes are new data already. Copying them again took longer than the crossover.
    const { factoryOptions, ...settings } = population.toJSON()
    this.last = {
      version: CHECKPOINT_VERSION,
      algorithm: algorithm.id,
      environment: { ...environment.description },
      seed: this.seed,
      generation: number,
      champion,
      best:
        previous != null && previous.fitness >= champion.fitness
          ? previous
          : champion,
      population: {
        ...structuredClone(settings),
        factoryOptions,
      } as FinishedGeneration['population'],
      ...(scheduleState !== undefined ? { schedule: scheduleState } : {}),
    }
    this.sealed = undefined
    return this.last
  }

  private saveSchedule(schedule: EvaluationSchedule | undefined): unknown {
    return structuredClone(schedule?.save?.(saveGenome))
  }

  /** Also undoes what the schedule learned from a generation that was dropped. */
  private restoreSchedule(schedule: EvaluationSchedule | undefined): void {
    const saved = this.last?.schedule ?? this.firstSchedule
    if (saved === undefined) return
    schedule?.restore?.(
      structuredClone(saved),
      (genome) =>
        loadGenome(
          this.options.algorithm,
          genome as SavedGenome
        ) as unknown as AnyGenome
    )
  }
}

function findOrganismByGenome<Ctx extends AlgorithmContext>(
  population: Population<Ctx>,
  genome: AnyGenome
): ReturnType<Population<Ctx>['best']> {
  for (const species of population.species.values()) {
    for (const organism of species.organisms) {
      if (organism.genome === genome && organism.fitness != null) {
        return organism
      }
    }
  }
  return null
}

function isSubstratePlanes(
  value: SubstratePoint[] | SubstratePoint[][]
): value is SubstratePoint[][] {
  const first = value[0]
  return first !== undefined && Array.isArray(first[0])
}

/**
 * Forwards `environment.description.substrate` into `inputConfig`/`outputConfig` for
 * `hyperneat`, `es-hyperneat`, and `des-hyperneat` when not explicitly overridden.
 * Plain `neat` and `cppn` ignore coordinates.
 */
function resolveSubstrateGenomeOptions<T extends Record<string, unknown>>(
  algorithmId: string,
  substrate: EnvironmentSubstrate | undefined,
  genomeOptions: T | undefined
): T | undefined {
  if (substrate == null) return genomeOptions
  const isFlat = algorithmId === 'hyperneat' || algorithmId === 'es-hyperneat'
  const isLayered = algorithmId === 'des-hyperneat'
  if (!isFlat && !isLayered) return genomeOptions

  const next: Record<string, unknown> = { ...genomeOptions }
  if (next.inputConfig === undefined) {
    if (isLayered && substrate.inputGroups !== undefined) {
      next.inputConfig = substrate.inputGroups
    } else if (substrate.inputs !== undefined) {
      next.inputConfig = isLayered
        ? isSubstratePlanes(substrate.inputs)
          ? substrate.inputs
          : [substrate.inputs]
        : isSubstratePlanes(substrate.inputs)
          ? substrate.inputs.flat()
          : substrate.inputs
    } else if (isFlat && substrate.inputGroups !== undefined) {
      next.inputConfig = substrate.inputGroups.flat()
    }
  }
  if (next.outputConfig === undefined) {
    if (isLayered && substrate.outputGroups !== undefined) {
      next.outputConfig = substrate.outputGroups
    } else if (substrate.outputs !== undefined) {
      next.outputConfig = isLayered
        ? isSubstratePlanes(substrate.outputs)
          ? substrate.outputs
          : [substrate.outputs]
        : isSubstratePlanes(substrate.outputs)
          ? substrate.outputs.flat()
          : substrate.outputs
    } else if (isFlat && substrate.outputGroups !== undefined) {
      next.outputConfig = substrate.outputGroups.flat()
    }
  }
  return next as T
}
