import type { AlgorithmContext, AnyErasedAlgorithm } from '@neat-evolution/core'
import { CPPNAlgorithm } from '@neat-evolution/cppn'
import { DESHyperNEATAlgorithm } from '@neat-evolution/des-hyperneat'
import { ESHyperNEATAlgorithm } from '@neat-evolution/es-hyperneat'
import {
  breed,
  copyElites,
  type Organism,
  type PopulationCreator,
  type ReproducerFactory,
  type Population,
} from '@neat-evolution/evolution'
import { HyperNEATAlgorithm } from '@neat-evolution/hyperneat'
import { NEATAlgorithm } from '@neat-evolution/neat'
import {
  registerReproducer,
  type ReproducerParts,
} from '@neat-evolution/worker-reproducer'
import { createMessage, type HandlerBase } from '@neat-evolution/worker-runtime'

export const algorithms = [
  NEATAlgorithm,
  CPPNAlgorithm,
  HyperNEATAlgorithm,
  ESHyperNEATAlgorithm,
  DESHyperNEATAlgorithm,
] as unknown as Array<AnyErasedAlgorithm & PopulationCreator<AlgorithmContext>>

/** Breeds without any worker: the reference for what `WorkerReproducer` has to do. */
export const createLocalReproducer: ReproducerFactory<Population> = (
  population
) => ({
  copyElites: async (speciesIds) => copyElites(population, speciesIds),
  reproduce: async (speciesIds, rng) => {
    const organisms: Organism[] = []
    for (const { organism, mutationRNG } of breed(
      population,
      speciesIds,
      rng
    )) {
      await organism.mutate(mutationRNG)
      organisms.push(organism)
    }
    return organisms
  },
})

export const start = createMessage<
  Omit<ReproducerParts, 'algorithm'> & { algorithm: string },
  null
>('START')

export const crash = createMessage<null, null>('CRASH')

export function registerTestReproducer(handler: HandlerBase): void {
  handler.register(start, ({ algorithm: id, ...parts }) => {
    const algorithm = algorithms.find((candidate) => candidate.id === id)
    if (algorithm == null) throw new Error(`Unknown algorithm ${id}`)
    registerReproducer(handler, { algorithm, ...parts })
    return null
  })
  handler.register(crash, () => {
    setTimeout(() => {
      throw new Error('the worker broke')
    })
    return new Promise<null>(() => {})
  })
}
