import type {
  AnyErasedAlgorithm,
  GenomeOptions,
  InitConfig,
} from '@neat-evolution/core'
import { Organism } from '@neat-evolution/evolution'
import { createRNG } from '@neat-evolution/utils'
import type { HandlerBase } from '@neat-evolution/worker-runtime'

import {
  type OrganismPayload,
  requestMutate,
  requestSetCPPNStateRedirect,
} from './actions.ts'
import { WorkerState } from './WorkerState.ts'

export interface ReproducerParts {
  algorithm: AnyErasedAlgorithm
  /** The algorithm's config data, from `population.configProvider.toJSON()`. */
  config: unknown
  genomeOptions: GenomeOptions
  initConfig: InitConfig
}

/** Lets a worker answer a `WorkerReproducer` on the main thread. */
export function registerReproducer(
  handler: HandlerBase,
  { algorithm, config, genomeOptions, initConfig }: ReproducerParts
): void {
  const configProvider = algorithm.createConfig(config)
  const stateUpdates: Array<Promise<unknown>> = []
  const state = algorithm.enableCustomState
    ? new WorkerState((key, oldKey) => {
        stateUpdates.push(
          handler.call(requestSetCPPNStateRedirect({ key, oldKey }))
        )
      })
    : new WorkerState()

  handler.register(requestMutate, async (offspring) => {
    const batchRates = offspring[0]?.mutationRates
    if (batchRates !== undefined) {
      Object.assign(configProvider.neat(), batchRates)
    }
    const mutated: OrganismPayload[] = []
    for (const { genome, organismState, mutationSeed } of offspring) {
      const organism = new Organism(
        algorithm.createGenome(
          configProvider,
          state,
          genomeOptions,
          initConfig,
          genome
        ),
        organismState.generation,
        organismState
      )
      try {
        await organism.mutate(createRNG(mutationSeed))
      } finally {
        await Promise.all(stateUpdates.splice(0))
      }
      mutated.push({
        genome: organism.genome.toFactoryOptions(),
        organismState: organism.toFactoryOptions(),
      })
    }
    return mutated
  })
}
