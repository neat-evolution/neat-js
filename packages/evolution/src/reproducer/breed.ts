import type { AlgorithmContext } from '@neat-evolution/core'
import type { RNG } from '@neat-evolution/utils'

import type { Organism } from '../Organism.ts'
import type { Population } from '../Population.ts'
import type { Species } from '../Species.ts'

export interface Offspring<Ctx extends AlgorithmContext> {
  organism: Organism<Ctx>
  /** Randomness for the mutation. There is none when offspring are not mutated. */
  mutationRNG?: RNG
}

/** Choose parents and cross them. The offspring still have to be mutated. */
export const breed = <Ctx extends AlgorithmContext>(
  population: Population<Ctx>,
  speciesIds: number[],
  rng: RNG
): Array<Offspring<Ctx>> => {
  const options = population.populationOptions
  const offspring: Array<Offspring<Ctx>> = []
  for (const id of speciesIds) {
    const species = population.species.get(id) as Species<Ctx>
    const reproductions = Math.floor(species.offsprings)
    for (let index = 0; index < reproductions; index++) {
      const father =
        rng.gen() < options.interspeciesReproductionProbability
          ? population.tournamentSelect(options.interspeciesTournamentSize, rng)
          : species.tournamentSelect(options.tournamentSize, rng)
      if (father == null) throw new Error('Unable to gather father organism')

      let organism: Organism<Ctx>
      if (rng.gen() < options.asexualReproductionProbability) {
        organism = father.asElite()
      } else {
        const mother = species.tournamentSelect(options.tournamentSize, rng)
        if (mother == null) throw new Error('Unable to gather mother organism')
        organism = mother.crossover(father, rng)
      }
      offspring.push(
        options.mutateOffspring
          ? {
              organism,
              mutationRNG: rng.derive(`offspring:${offspring.length}`),
            }
          : { organism }
      )
    }
  }
  return offspring
}
