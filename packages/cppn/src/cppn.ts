import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  EvolutionOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import { evolve } from '@neat-evolution/evolution'

import type { CPPNGenomeOptions } from './CPPNGenomeOptions.ts'
import {
  type CPPNReproducerFactory,
  createPopulation,
} from './createPopulation.ts'

export const cppn = async (
  createReproducer: CPPNReproducerFactory,
  evaluator: Evaluator,
  evolutionOptions: Partial<
    EvolutionOptions<ReturnType<typeof createPopulation>>
  >,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: CPPNGenomeOptions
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
