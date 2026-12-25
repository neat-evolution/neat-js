import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  EvolutionOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import { evolve } from '@neat-evolution/evolution'

import {
  createPopulation,
  type NEATReproducerFactory,
} from './createPopulation.ts'
import type { NEATGenomeOptions } from './NEATGenomeOptions.ts'

export const neat = async (
  createReproducer: NEATReproducerFactory,
  evaluator: Evaluator,
  evolutionOptions: Partial<
    EvolutionOptions<ReturnType<typeof createPopulation>>
  >,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: NEATGenomeOptions
) => {
  const population = createPopulation(
    createReproducer,
    evaluator,
    neatConfigOptions,
    populationOptions,
    genomeOptions
  )

  return await evolve(population, evolutionOptions)
}
