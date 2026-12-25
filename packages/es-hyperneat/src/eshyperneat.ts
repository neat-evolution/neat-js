import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  EvolutionOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import { evolve } from '@neat-evolution/evolution'

import {
  createPopulation,
  type ESHyperNEATReproducerFactory,
} from './createPopulation.ts'
import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.ts'

export const eshyperneat = async (
  createReproducer: ESHyperNEATReproducerFactory,
  evaluator: Evaluator,
  evolutionOptions: Partial<
    EvolutionOptions<ReturnType<typeof createPopulation>>
  >,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: ESHyperNEATGenomeOptions
) => {
  const population = createPopulation(
    createReproducer,
    evaluator,
    neatConfigOptions,
    populationOptions,
    genomeOptions
  )

  await evolve(population, evolutionOptions)

  return population.best()
}
