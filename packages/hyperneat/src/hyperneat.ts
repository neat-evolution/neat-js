import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  EvolutionOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import { evolve } from '@neat-evolution/evolution'

import {
  createPopulation,
  type HyperNEATReproducerFactory,
} from './createPopulation.ts'
import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'

export const hyperneat = async (
  createReproducer: HyperNEATReproducerFactory,
  evaluator: Evaluator,
  evolutionOptions: Partial<
    EvolutionOptions<ReturnType<typeof createPopulation>>
  >,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: HyperNEATGenomeOptions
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
