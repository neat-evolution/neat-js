import type { AlgorithmContext } from '@neat-evolution/core'
import type { RNG } from '@neat-evolution/utils'

import type { Organism } from '../Organism.ts'
import type { Population } from '../Population.ts'

import { breed } from './breed.ts'
import { copyElites } from './copyElites.ts'
import type { Reproducer } from './Reproducer.ts'

/** Breeds a population in this thread. */
export const createReproducer = <Ctx extends AlgorithmContext>(
  population: Population<Ctx>
): Reproducer => {
  return {
    copyElites: async (speciesIds: number[]) =>
      copyElites(population, speciesIds) as unknown as Organism[],
    reproduce: async (speciesIds: number[], rng: RNG) => {
      const organisms: Array<Organism<Ctx>> = []
      for (const child of breed(population, speciesIds, rng)) {
        if (child.mutationRNG != null) {
          await child.organism.mutate(child.mutationRNG)
        }
        organisms.push(child.organism)
      }
      return organisms as unknown as Organism[]
    },
  }
}
