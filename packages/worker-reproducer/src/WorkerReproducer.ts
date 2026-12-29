import type { AlgorithmContext } from '@neat-evolution/core'
import {
  breed,
  copyElites,
  Organism,
  type Population,
  type Reproducer,
} from '@neat-evolution/evolution'
import type { RNG } from '@neat-evolution/utils'
import {
  chooseWorkerPageSize,
  createWorkerPages,
  type Dispatcher,
} from '@neat-evolution/worker-runtime'

import {
  type MutationRatesPayload,
  type OffspringPayload,
  requestMutate,
  requestSetCPPNStateRedirect,
} from './actions.ts'
import type { CloneCPPNState } from './WorkerCustomState.ts'

export interface WorkerReproducerOptions {
  /** Workers that called `registerReproducer`. Whoever made the dispatcher also closes it. */
  dispatcher: Dispatcher
  /** How many offspring one message carries. It follows from the population by default. */
  mutationPageSize?: number
}

/**
 * Breeds a population. Parents are chosen and crossed in this thread, in a fixed order. Mutation
 * runs in workers.
 */
export class WorkerReproducer<
  Ctx extends AlgorithmContext = AlgorithmContext,
> implements Reproducer {
  private readonly population: Population<Ctx>
  private readonly dispatcher: Dispatcher
  private readonly mutationPageSize: number | undefined
  private mutationRates: MutationRatesPayload | undefined

  constructor(
    population: Population<Ctx>,
    { dispatcher, mutationPageSize }: WorkerReproducerOptions
  ) {
    if (
      mutationPageSize != null &&
      (!Number.isInteger(mutationPageSize) || mutationPageSize <= 0)
    ) {
      throw new RangeError('mutationPageSize must be a positive integer')
    }
    this.population = population
    this.dispatcher = dispatcher
    this.mutationPageSize = mutationPageSize
    dispatcher.addMessageHandler(requestSetCPPNStateRedirect, (message) => {
      const { key, oldKey } = message.payload
      cloneCPPNStateOf(population.stateProvider.neat())(key, oldKey)
      return null
    })
  }

  public setMutationRates(rates: MutationRatesPayload | undefined): void {
    this.mutationRates = rates
  }

  public async copyElites(speciesIds: number[]): Promise<Organism[]> {
    return copyElites(this.population, speciesIds) as unknown as Organism[]
  }

  public async reproduce(speciesIds: number[], rng: RNG): Promise<Organism[]> {
    const { algorithm, configProvider, stateProvider, genomeOptions } =
      this.population
    const mutationRates = this.mutationRates
    const offspring = breed(this.population, speciesIds, rng).map(
      ({ organism, mutationRNG }): OffspringPayload => ({
        genome: organism.genome.toFactoryOptions(),
        organismState: organism.toFactoryOptions(),
        mutationSeed: mutationRNG.toSeed(),
        ...(mutationRates !== undefined ? { mutationRates } : {}),
      })
    )
    const pageSize =
      this.mutationPageSize ??
      chooseWorkerPageSize(offspring.length, this.dispatcher.threadCount)
    const pages = await Promise.all(
      createWorkerPages(offspring, pageSize).map((page) =>
        this.dispatcher.call(requestMutate(page))
      )
    )
    return pages
      .flat()
      .map(
        ({ genome, organismState }) =>
          new Organism(
            algorithm.createGenome(
              configProvider,
              stateProvider,
              genomeOptions,
              this.population.initConfig,
              genome as never
            ),
            organismState.generation,
            organismState
          )
      ) as unknown as Organism[]
  }
}

function cloneCPPNStateOf(state: object): CloneCPPNState {
  if ('custom' in state) {
    const { custom } = state
    if (
      custom != null &&
      typeof custom === 'object' &&
      'cloneState' in custom &&
      typeof custom.cloneState === 'function'
    ) {
      return custom.cloneState.bind(custom) as CloneCPPNState
    }
  }
  throw new Error('State provider does not support custom state')
}
