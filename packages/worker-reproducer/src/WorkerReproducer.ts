import {
  Organism,
  type Population,
  type Reproducer,
  type Species,
} from '@neat-evolution/evolution'
import type { RNG } from '@neat-evolution/utils'
import {
  type CallOptions,
  chooseWorkerPageSize,
  createWorkerPages,
  Dispatcher,
  type WorkerMessage,
  WorkerPool,
} from '@neat-evolution/worker-runtime'

import {
  ActionType,
  type CPPNStateRedirectPayload,
  type EmptyPayload,
  initReproducer,
  type MutationOrganismPayload,
  type OrganismBatchPayload,
  type ReproduceBatchPayload,
  requestReproduceBatch,
  terminate as terminateAction,
} from './actions.js'
import type { WorkerReproducerOptions } from './WorkerReproducerOptions.js'

interface CloneableCustomState {
  custom: {
    cloneState: (
      key: CPPNStateRedirectPayload['key'],
      oldKey: CPPNStateRedirectPayload['oldKey']
    ) => void
  }
}

export class WorkerReproducer implements Reproducer {
  public readonly population: Population<any>
  public readonly algorithmModuleSpecifier: string
  public readonly threadCount: number
  public readonly mutationPageSize: number | undefined
  public readonly initPromise: Promise<void>
  public readonly options: WorkerReproducerOptions

  private readonly pool: WorkerPool
  private readonly dispatcher: Dispatcher
  private readonly callOptions: CallOptions
  private readonly shutdownTimeoutMs: number | undefined
  private readonly signal: AbortSignal | undefined
  private readonly abortHandler: (() => void) | undefined
  private terminatePromise: Promise<void> | undefined

  constructor(population: Population<any>, options: WorkerReproducerOptions) {
    this.options = options
    this.population = population
    this.algorithmModuleSpecifier =
      options.algorithmModuleSpecifier ?? population.algorithm.moduleSpecifier
    this.threadCount = options.threadCount
    this.mutationPageSize = options.mutationPageSize
    if (
      options.mutationPageSize != null &&
      (!Number.isInteger(options.mutationPageSize) ||
        options.mutationPageSize <= 0)
    ) {
      throw new RangeError('mutationPageSize must be a positive integer')
    }
    this.callOptions = {
      ...(options.callTimeoutMs != null
        ? { timeout: options.callTimeoutMs }
        : {}),
      ...(options.signal != null ? { signal: options.signal } : {}),
    }
    this.shutdownTimeoutMs = options.shutdownTimeoutMs
    this.signal = options.signal

    const workerScriptUrl =
      options.workerScriptUrl ??
      new URL('./workerReproducerScript.js', import.meta.url)
    this.pool = new WorkerPool({
      threadCount: options.threadCount,
      taskCount: population.populationOptions.populationSize,
      workerScriptUrl,
      workerOptions: {
        name: 'WorkerReproducer',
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
    this.addTypedMessageHandler(
      ActionType.REQUEST_SET_CPPN_STATE_REDIRECT,
      this.handleRequestSetCPPNStateRedirect.bind(this)
    )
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
  }

  public async terminate(): Promise<void> {
    this.terminatePromise ??= this.terminateWorkers()
    await this.terminatePromise
  }

  public async copyElites(speciesIds: number[]): Promise<Organism<any>[]> {
    await this.initPromise
    const elites: Organism<any>[] = []
    for (const speciesId of speciesIds) {
      const species = this.population.species.get(speciesId) as Species<any>
      const elitesTakenFromOffspring = Math.min(
        this.population.populationOptions.elitesFromOffspring,
        Math.floor(species.offsprings)
      )
      species.elites += elitesTakenFromOffspring
      species.offsprings -= elitesTakenFromOffspring

      for (let index = 0; index < species.elites; index++) {
        const organism = species.organisms[index % species.size]
        if (organism == null) throw new Error('Missing elite organism')
        elites.push(organism.asElite())
      }
    }
    return elites
  }

  public async reproduce(
    speciesIds: number[],
    rng: RNG
  ): Promise<Organism<any>[]> {
    await this.initPromise
    const batches = this.createMutationBatches(speciesIds, rng)
    const batchResults = await Promise.all(
      batches.map(async (batch) => {
        const data = await this.dispatcher.call<OrganismBatchPayload>(
          requestReproduceBatch(batch),
          this.callOptions
        )
        return data.organisms
      })
    )

    const organisms: Organism<any>[] = []
    for (const payloads of batchResults) {
      for (const payload of payloads) {
        const genome = this.population.algorithm.createGenome(
          this.population.configProvider,
          this.population.stateProvider,
          this.population.genomeOptions,
          this.population.initConfig,
          payload.genome
        )
        organisms.push(
          new Organism(
            genome,
            payload.organismState.generation,
            payload.organismState
          )
        )
      }
    }
    return organisms
  }

  protected async initWorkers(): Promise<void> {
    await this.pool.ready()
    await Promise.all(
      this.pool.getWorkers().map(async (worker, workerIndex) => {
        await this.dispatcher.callOnWorker(
          worker,
          initReproducer({
            workerIndex,
            reproducerOptions: {
              ...(this.options.enableCustomState != null
                ? { enableCustomState: this.options.enableCustomState }
                : {}),
            },
            populationOptions: this.population.populationOptions,
            configData: this.population.configProvider.toJSON(),
            genomeOptions: this.population.genomeOptions,
            initConfig: this.population.initConfig,
            algorithmModuleSpecifier: this.algorithmModuleSpecifier,
          }),
          this.callOptions
        )
      })
    )
  }

  private createMutationBatches(
    speciesIds: number[],
    rng: RNG
  ): ReproduceBatchPayload[] {
    const jobs: MutationOrganismPayload[] = []
    let offspringIndex = 0

    for (const speciesId of speciesIds) {
      const species = this.population.species.get(speciesId) as Species<any>
      const reproductions = Math.floor(species.offsprings)
      for (let index = 0; index < reproductions; index++) {
        const father =
          rng.gen() <
          this.population.populationOptions.interspeciesReproductionProbability
            ? this.population.tournamentSelect(
                this.population.populationOptions.interspeciesTournamentSize,
                rng
              )
            : species.tournamentSelect(
                this.population.populationOptions.tournamentSize,
                rng
              )
        if (father == null) {
          throw new Error('Unable to gather father organism')
        }

        let child: Organism<any>
        if (
          rng.gen() <
          this.population.populationOptions.asexualReproductionProbability
        ) {
          child = father.asElite()
        } else {
          const mother = species.tournamentSelect(
            this.population.populationOptions.tournamentSize,
            rng
          )
          if (mother == null) {
            throw new Error('Unable to gather mother organism')
          }
          child = mother.crossover(father, rng)
        }

        jobs.push({
          genome: child.genome.toFactoryOptions(),
          organismState: child.toFactoryOptions(),
          mutationSeed: rng.derive(`offspring:${offspringIndex}`).toSeed(),
        })
        offspringIndex++
      }
    }

    const pageSize =
      this.mutationPageSize != null
        ? this.mutationPageSize
        : chooseWorkerPageSize(jobs.length, this.threadCount)
    return createWorkerPages(jobs, pageSize).map((organisms) => ({ organisms }))
  }

  private addTypedMessageHandler<P, R>(
    type: string,
    handler: (action: WorkerMessage<P>) => Promise<R> | R
  ): void {
    this.dispatcher.addMessageHandler(type, async (action) => {
      return await handler(action as WorkerMessage<P>)
    })
  }

  private handleRequestSetCPPNStateRedirect(
    action: WorkerMessage<CPPNStateRedirectPayload>
  ): EmptyPayload {
    const state = this.population.stateProvider.neat()
    if (!this.hasCloneableCustomState(state)) {
      throw new Error('State provider does not support custom state')
    }
    state.custom.cloneState(action.payload.key, action.payload.oldKey)
    return {}
  }

  private hasCloneableCustomState(
    state: object
  ): state is object & CloneableCustomState {
    return (
      'custom' in state &&
      state.custom != null &&
      typeof state.custom === 'object' &&
      'cloneState' in state.custom &&
      typeof state.custom.cloneState === 'function'
    )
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
}
