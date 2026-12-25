import type { AlgorithmContext } from '@neat-evolution/core'

import type { Organism } from '../Organism.ts'
import type { Population } from '../Population.ts'
import type { Species } from '../Species.ts'

/** Copy the best organisms of each species, without crossover or mutation. */
export const copyElites = <Ctx extends AlgorithmContext>(
  population: Population<Ctx>,
  speciesIds: number[]
): Array<Organism<Ctx>> => {
  const elites: Array<Organism<Ctx>> = []
  for (const id of speciesIds) {
    const species = population.species.get(id) as Species<Ctx>
    // Steal elites from number of offsprings
    const elitesTakenFromOffspring = Math.min(
      population.populationOptions.elitesFromOffspring,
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
