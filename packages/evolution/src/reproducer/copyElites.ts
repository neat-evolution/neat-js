import type { AlgorithmContext } from '@neat-evolution/core'

import type { Organism } from '../Organism.ts'
import type { Population } from '../Population.ts'
import type { Species } from '../Species.ts'

/** Copy the organisms that each species keeps, without crossover or mutation. */
export const copyElites = <Ctx extends AlgorithmContext>(
  population: Population<Ctx>,
  speciesIds: number[]
): Array<Organism<Ctx>> => {
  const elites: Array<Organism<Ctx>> = []
  for (const id of speciesIds) {
    const species = population.species.get(id) as Species<Ctx>
    for (const organism of species.keepers) {
      const elite = organism.asElite()
      elite.record = organism.record
      elites.push(elite)
    }
  }
  return elites
}
