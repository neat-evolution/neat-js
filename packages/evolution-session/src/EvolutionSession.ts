import type {
  Algorithm,
  AlgorithmContext,
  AnyErasedAlgorithm,
  ConfigDataOf,
  ConfigFactoryOptionsOf,
  GenomeFactoryOptionsOf,
  GenomeOptionsOf,
  InitConfig,
  LinkDataOf,
  NodeHiddenDataOf,
  StateDataOf,
} from '@neat-evolution/core'
import type {
  Environment,
  EnvironmentConfig,
} from '@neat-evolution/environment'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  EvolutionOptions,
  PopulationCreator,
  PopulationOptions,
  Reproducer,
} from '@neat-evolution/evolution'
import {
  defaultEvolutionOptions,
  defaultPopulationOptions,
  evolve,
  Organism,
  type OrganismData,
  type Population,
  type PopulationData,
  type PopulationFactoryOptions,
} from '@neat-evolution/evolution'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createExecutor } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import { createRNG, type RNG } from '@neat-evolution/utils'
import {
  createEvaluator as createWorkerEvaluator,
  type WorkerEvaluator,
  type WorkerEvaluatorOptions,
} from '@neat-evolution/worker-evaluator'
import {
  createReproducerFactory as createWorkerReproducerFactory,
  type Terminable,
  type WorkerReproducerOptions,
} from '@neat-evolution/worker-reproducer'
import { hardwareConcurrency } from '@neat-evolution/worker-runtime'
import {
  EVALUATION_LOCAL_OPTIMIZER_STATE,
  EVOLUTION_SESSION_CHECKPOINT_VERSION,
  type EvolutionSessionCheckpoint,
} from './EvolutionSessionCheckpoint.js'
import type {
  EvolutionSessionOptions,
  ModuleLearnerConfig,
  WorkerEvaluationBackendConfig,
} from './EvolutionSessionConfig.js'
import { createEvolutionSessionConfig } from './EvolutionSessionConfig.js'

const DEFAULT_EXECUTOR_MODULE_SPECIFIER = '@neat-evolution/executor'
type SessionOperation = 'idle' | 'initializing' | 'evolving' | 'terminating'

export class EvolutionSession<Ctx extends AlgorithmContext = AlgorithmContext> {
  private readonly algorithm: Algorithm<Ctx> & PopulationCreator<Ctx>
  private readonly task: EnvironmentConfig
  private readonly taskModuleSpecifier: string
  private readonly learner: ModuleLearnerConfig | undefined
  private readonly schedule: EvaluationSchedule
  private readonly evolutionOptions: EvolutionOptions
  private readonly populationOptions: PopulationOptions
  private readonly configData: ConfigDataOf<Ctx> | undefined
  private readonly genomeOptions: GenomeOptionsOf<Ctx>
  private readonly populationFactoryOptions:
    | PopulationFactoryOptions<
        ConfigDataOf<Ctx>,
        StateDataOf<Ctx>,
        NodeHiddenDataOf<Ctx>,
        LinkDataOf<Ctx>,
        GenomeFactoryOptionsOf<Ctx>,
        GenomeOptionsOf<Ctx>
      >
    | undefined
  private readonly backend: WorkerEvaluationBackendConfig
  private readonly rng: RNG
  private readonly telemetry: MetricSink | undefined
  private readonly signal: AbortSignal | undefined
  private readonly initialEvolutionIteration: number
  private readonly initialPopulationInitialized: boolean

  private readonly terminables = new Set<Terminable>()
  private population: Population<Ctx> | undefined
  private initialized = false
  private populationInitialized: boolean
  private checkpointSafe: boolean
  private nextEvolutionIteration: number
  private activeOperation: SessionOperation = 'idle'

  constructor(config: EvolutionSessionOptions<Ctx>) {
    const resolvedConfig = createEvolutionSessionConfig(config)
    if (resolvedConfig.algorithm == null) {
      throw new Error('EvolutionSession requires an algorithm')
    }
    if (resolvedConfig.task == null) {
      throw new Error('EvolutionSession requires a task')
    }

    this.algorithm = resolvedConfig.algorithm
    this.task = resolvedConfig.task
    this.taskModuleSpecifier = resolvedConfig.taskModuleSpecifier
    this.learner = resolvedConfig.learner
    this.schedule = resolvedConfig.schedule
    this.evolutionOptions = {
      ...defaultEvolutionOptions,
      ...resolvedConfig.evolutionOptions,
    }
    this.populationOptions = {
      ...defaultPopulationOptions,
      ...resolvedConfig.populationOptions,
    }
    this.configData = resolvedConfig.configData
    const baseGenomeOptions =
      resolvedConfig.genomeOptions ??
      ({ ...resolvedConfig.algorithm.defaultOptions } as GenomeOptionsOf<Ctx>)
    // Agent-backed evaluation requires gradient ownership in created genomes.
    this.genomeOptions =
      resolvedConfig.learner != null
        ? ({
            ...baseGenomeOptions,
            enableBackprop: true,
          } as GenomeOptionsOf<Ctx>)
        : baseGenomeOptions
    this.populationFactoryOptions = resolvedConfig.populationFactoryOptions
    this.backend = resolvedConfig.backend
    this.rng = resolvedConfig.rng ?? createRNG()
    this.telemetry = resolvedConfig.telemetry
    this.signal = resolvedConfig.signal
    this.initialEvolutionIteration =
      resolvedConfig.restoredNextEvolutionIteration ?? 0
    this.nextEvolutionIteration = this.initialEvolutionIteration
    this.initialPopulationInitialized =
      resolvedConfig.restoredPopulationInitialized === true
    this.populationInitialized = this.initialPopulationInitialized
    this.checkpointSafe = this.initialPopulationInitialized
  }

  /** Create evaluator, reproducer, population. Idempotent. */
  async init(): Promise<void> {
    if (this.initialized) return
    await this.runExclusive('initializing', () => this.initInternal())
  }

  private async initInternal(): Promise<void> {
    if (this.initialized) {
      return
    }

    const result = this.createWorkerFactories()

    const evaluator: Evaluator = result.evaluator
    const createReproducer: (population: Population<Ctx>) => Reproducer =
      result.createReproducer

    this.population = this.algorithm.createPopulation(
      createReproducer,
      evaluator,
      this.configData as ConfigDataOf<Ctx>,
      this.populationOptions,
      this.genomeOptions,
      this.populationFactoryOptions
    )

    this.initialized = true
  }

  /** Run initial mutations + first evaluation. Call after init(). */
  async initializePopulation(): Promise<void> {
    if (this.initialized && this.populationInitialized) return
    await this.runExclusive('initializing', () =>
      this.initializePopulationInternal()
    )
  }

  private async initializePopulationInternal(): Promise<void> {
    if (!this.initialized) {
      await this.initInternal()
    }
    if (this.populationInitialized) return

    const population = this.population
    if (population == null) {
      throw new Error('Population not created')
    }

    const initialMutations = this.evolutionOptions.initialMutations
    if (initialMutations > 0) {
      const initRng = this.rng.derive('initial-mutations')
      for (let i = 0; i < initialMutations; i++) {
        await population.mutate(initRng.derive(`round:${i}`))
      }
    }
    const initEvalRng = this.rng.derive('initial-evaluation')
    await population.evaluate(initEvalRng)

    this.populationInitialized = true
    this.checkpointSafe = true
  }

  /** Run the evolution loop. Calls init() + initializePopulation() if needed.
   *  Can be called multiple times — population state persists between calls.
   *  Returns the best organism found. */
  async evolve(
    options?: Partial<EvolutionOptions>
  ): Promise<Organism<Ctx> | undefined> {
    return this.runExclusive('evolving', () => this.evolveInternal(options))
  }

  private async evolveInternal(
    options?: Partial<EvolutionOptions>
  ): Promise<Organism<Ctx> | undefined> {
    if (!this.initialized) {
      await this.initInternal()
    }
    if (!this.populationInitialized) {
      await this.initializePopulationInternal()
    }

    const population = this.population
    if (population == null) {
      throw new Error('Population not created')
    }

    const evolveOptions: EvolutionOptions = {
      ...this.evolutionOptions,
      ...options,
      initialMutations: 0,
      rng: this.rng,
      iterationOffset: this.nextEvolutionIteration,
    }
    const onIterationStart = evolveOptions.onIterationStart
    evolveOptions.onIterationStart = (currentPopulation, iteration) => {
      this.checkpointSafe = false
      onIterationStart?.(currentPopulation, iteration)
    }
    const onIterationComplete = evolveOptions.onIterationComplete
    evolveOptions.onIterationComplete = (currentPopulation, iteration) => {
      this.nextEvolutionIteration = iteration + 1
      this.checkpointSafe = true
      onIterationComplete?.(currentPopulation, iteration)
    }
    if (this.telemetry != null) {
      evolveOptions.telemetry = this.telemetry
    }
    if (this.signal != null) {
      evolveOptions.signal = this.signal
    }

    return evolve(population, evolveOptions)
  }

  /** Tear down workers and release resources. */
  async terminate(): Promise<void> {
    if (!this.initialized && this.terminables.size === 0) return
    await this.runExclusive('terminating', () => this.terminateInternal())
  }

  private async terminateInternal(): Promise<void> {
    for (const terminable of this.terminables) {
      await terminable.terminate()
    }
    this.terminables.clear()
    this.initialized = false
    this.populationInitialized = this.initialPopulationInitialized
    this.checkpointSafe = this.initialPopulationInitialized
    this.nextEvolutionIteration = this.initialEvolutionIteration
    this.population = undefined
  }

  /** Access the population after init/evolve. */
  get currentPopulation(): Population<Ctx> | undefined {
    return this.population
  }

  /** Capture a complete deterministic generation-boundary checkpoint. */
  createCheckpoint(): EvolutionSessionCheckpoint<Ctx> {
    if (this.activeOperation !== 'idle') {
      throw new Error(
        `Cannot checkpoint while EvolutionSession is ${this.activeOperation}`
      )
    }
    const population = this.population
    if (
      !this.initialized ||
      !this.populationInitialized ||
      !this.checkpointSafe ||
      population == null
    ) {
      throw new Error(
        'EvolutionSession checkpoint requires an initialized, safe, fully evaluated generation boundary'
      )
    }
    const checkpoint: EvolutionSessionCheckpoint<Ctx> = {
      version: EVOLUTION_SESSION_CHECKPOINT_VERSION,
      algorithmId: this.algorithm.id,
      taskModuleSpecifier: this.taskModuleSpecifier,
      ...(this.learner == null
        ? {}
        : {
            learner: {
              moduleSpecifier: this.learner.moduleSpecifier,
              inheritance: this.learner.inheritance,
              ...(this.learner.options == null
                ? {}
                : { options: this.learner.options }),
            },
          }),
      optimizerStateLifetime: EVALUATION_LOCAL_OPTIMIZER_STATE,
      rngSeed: this.rng.toSeed(),
      nextEvolutionIteration: this.nextEvolutionIteration,
      populationInitialized: true,
      population: population.toJSON(),
    }
    return structuredClone(checkpoint)
  }

  /** Convert an organism to a sync executor for inference. */
  organismToExecutor(organism: Organism<Ctx>): StaticExecutor {
    return createExecutor(this.algorithm.createPhenotype(organism.genome))
  }

  /** Deserialize an organism from previously saved OrganismData.
   *  Uses the algorithm's createGenome to reconstruct the genome.
   *  Works independently of population state — does not require init(). */
  createOrganism(
    organismData: OrganismData<
      ConfigDataOf<Ctx>,
      StateDataOf<Ctx>,
      NodeHiddenDataOf<Ctx>,
      LinkDataOf<Ctx>,
      GenomeFactoryOptionsOf<Ctx>,
      GenomeOptionsOf<Ctx>
    >
  ): Organism<Ctx> {
    const configProvider = this.algorithm.createConfig(
      organismData.genome.config as ConfigFactoryOptionsOf<Ctx>
    )
    const stateProvider = this.algorithm.createState(organismData.genome.state)
    const initConfig: InitConfig = this.task.description
    const genome = this.algorithm.createGenome(
      configProvider,
      stateProvider,
      organismData.genome.genomeOptions,
      initConfig,
      organismData.genome.factoryOptions
    )
    return new Organism<Ctx>(
      genome,
      organismData.organismState.generation,
      organismData.organismState
    )
  }

  /** Get the current population's serialized state for persistence.
   *  Returns PopulationData which can be saved to IndexedDB, file, etc.
   *  The `factoryOptions` field can be passed back as `population.factoryOptions`
   *  in new EvolutionSessionOptions to restore the population. */
  getPopulationData(): PopulationData<
    ConfigDataOf<Ctx>,
    StateDataOf<Ctx>,
    NodeHiddenDataOf<Ctx>,
    LinkDataOf<Ctx>,
    GenomeFactoryOptionsOf<Ctx>,
    GenomeOptionsOf<Ctx>
  > {
    const population = this.population
    if (population == null) {
      throw new Error('Population not initialized')
    }
    return population.toJSON()
  }

  /** Get the best organism's executor. Throws if no best found. */
  getBestExecutor(): StaticExecutor {
    const population = this.population
    if (population == null) {
      throw new Error('Population not initialized')
    }
    const best = population.best()
    if (best == null) {
      throw new Error('No best organism found')
    }
    return this.organismToExecutor(best)
  }

  private createWorkerFactories() {
    const backend = this.backend
    const algorithmModuleSpecifier =
      backend.algorithmModuleSpecifier ?? this.algorithm.moduleSpecifier
    const executorModuleSpecifier =
      backend.executorModuleSpecifier ?? DEFAULT_EXECUTOR_MODULE_SPECIFIER
    const threadCount =
      backend.threadCount ?? Math.max(1, hardwareConcurrency - 1)
    const taskCount = backend.taskCount ?? this.populationOptions.populationSize

    const reproducerOptions: WorkerReproducerOptions = {
      algorithmModuleSpecifier,
      threadCount,
      enableCustomState: this.algorithm.enableCustomState,
    }
    if (this.signal != null) reproducerOptions.signal = this.signal
    if (backend.callTimeoutMs != null) {
      reproducerOptions.callTimeoutMs = backend.callTimeoutMs
    }
    if (backend.startupTimeoutMs != null) {
      reproducerOptions.startupTimeoutMs = backend.startupTimeoutMs
    }
    if (backend.shutdownTimeoutMs != null) {
      reproducerOptions.shutdownTimeoutMs = backend.shutdownTimeoutMs
    }
    if (backend.reproducerWorkerScriptUrl != null) {
      reproducerOptions.workerScriptUrl = backend.reproducerWorkerScriptUrl
    }
    if (backend.verbose != null) {
      reproducerOptions.verbose = backend.verbose
    }

    const reproducerFactory = createWorkerReproducerFactory<Population<Ctx>>(
      reproducerOptions,
      this.terminables
    )

    const evaluatorOptions: WorkerEvaluatorOptions = {
      algorithmModuleSpecifier,
      taskModuleSpecifier: this.taskModuleSpecifier,
      executorModuleSpecifier,
      taskCount,
      threadCount,
      schedule: this.schedule,
    }
    if (this.signal != null) evaluatorOptions.signal = this.signal
    if (backend.callTimeoutMs != null) {
      evaluatorOptions.callTimeoutMs = backend.callTimeoutMs
    }
    if (backend.startupTimeoutMs != null) {
      evaluatorOptions.startupTimeoutMs = backend.startupTimeoutMs
    }
    if (backend.shutdownTimeoutMs != null) {
      evaluatorOptions.shutdownTimeoutMs = backend.shutdownTimeoutMs
    }
    if (backend.evaluatorWorkerScriptUrl != null) {
      evaluatorOptions.workerScriptUrl = backend.evaluatorWorkerScriptUrl
    }
    if (backend.verbose != null) {
      evaluatorOptions.verbose = backend.verbose
    }
    if (this.learner != null) {
      evaluatorOptions.runtimeModuleSpecifiers = {
        createAgent: this.learner.moduleSpecifier,
      }
      evaluatorOptions.runtimeData = {
        agentOptions: {
          ...(this.learner.options ?? {}),
          inheritance: this.learner.inheritance,
        },
      }
    }
    if (this.telemetry != null) {
      evaluatorOptions.telemetry = this.telemetry
    }
    const algorithm = this.algorithm as unknown as AnyErasedAlgorithm
    // WorkerEvaluator only uses toFactoryOptions() from the environment —
    // safe to cast EnvironmentConfig to Environment for the constructor
    const environment = this.task as Environment
    const workerEvaluator: WorkerEvaluator = createWorkerEvaluator(
      algorithm,
      environment,
      evaluatorOptions
    )
    this.terminables.add(workerEvaluator)

    return {
      evaluator: workerEvaluator as Evaluator,
      createReproducer: reproducerFactory,
    }
  }

  private async runExclusive<T>(
    operation: Exclude<SessionOperation, 'idle'>,
    callback: () => Promise<T>
  ): Promise<T> {
    if (this.activeOperation !== 'idle') {
      throw new Error(
        `EvolutionSession is already ${this.activeOperation}; cannot start ${operation}`
      )
    }
    this.activeOperation = operation
    try {
      return await callback()
    } finally {
      this.activeOperation = 'idle'
    }
  }
}
