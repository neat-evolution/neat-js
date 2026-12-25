import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  EvolutionOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import { evolve } from '@neat-evolution/evolution'

import {
  createPopulation,
  type DESHyperNEATReproducerFactory,
} from './createPopulation.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'

export const deshyperneat = async (
  createReproducer: DESHyperNEATReproducerFactory,
  evaluator: Evaluator,
  evolutionOptions: Partial<
    EvolutionOptions<ReturnType<typeof createPopulation>>
  >,
  neatConfigOptions: Partial<NEATConfigOptions>,
  cppnConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: DESHyperNEATGenomeOptions
) => {
  const population = createPopulation(
    createReproducer,
    evaluator,
    neatConfigOptions,
    cppnConfigOptions,
    populationOptions,
    genomeOptions
  )

  await evolve(population, evolutionOptions)

  return population.best()
}
