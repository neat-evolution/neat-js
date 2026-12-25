import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  Population,
  PopulationFactory,
  PopulationFactoryOptions,
  PopulationOptions,
  ReproducerFactory,
} from '@neat-evolution/evolution'

import { NEATAlgorithm } from './NEATAlgorithm.ts'
import type { NEATContext } from './NEATContext.ts'
import type { NEATGenomeOptions } from './NEATGenomeOptions.ts'

export type NEATPopulation = Population<NEATContext>

export type NEATReproducerFactory = ReproducerFactory<NEATPopulation>

export const createPopulation: PopulationFactory<NEATContext> = (
  createReproducer: NEATReproducerFactory,
  evaluator: Evaluator,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: NEATGenomeOptions,
  populationFactoryOptions?: PopulationFactoryOptions<
    NEATContext['Config']['Data'],
    NEATContext['State']['Data'],
    NEATContext['Node']['HiddenData'],
    NEATContext['Link']['Data'],
    NEATContext['Genome']['FactoryOptions'],
    NEATContext['Genome']['Options']
  >
): NEATPopulation =>
  NEATAlgorithm.createPopulation(
    createReproducer,
    evaluator,
    { neat: neatConfigOptions },
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  )
