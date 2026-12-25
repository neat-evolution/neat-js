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
    for (let index = 0; index < species.elites; index++) {
      const organism = species.organisms[index]
      if (organism == null) throw new Error('Missing elite organism')
      elites.push(organism.asElite())
    }
  }
  return elites
}
