import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  Population,
  PopulationFactory,
  PopulationFactoryOptions,
  PopulationOptions,
  ReproducerFactory,
} from '@neat-evolution/evolution'

import { CPPNAlgorithm } from './CPPNAlgorithm.ts'
import type { CPPNContext } from './CPPNContext.ts'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.ts'

export type CPPNPopulation = Population<CPPNContext>

export type CPPNReproducerFactory = ReproducerFactory<CPPNPopulation>

export const createPopulation: PopulationFactory<CPPNContext> = (
  createReproducer: CPPNReproducerFactory,
  evaluator: Evaluator,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: CPPNGenomeOptions,
  populationFactoryOptions?: PopulationFactoryOptions<
    CPPNContext['Config']['Data'],
    CPPNContext['State']['Data'],
    CPPNContext['Node']['HiddenData'],
    CPPNContext['Link']['Data'],
    CPPNContext['Genome']['FactoryOptions'],
    CPPNContext['Genome']['Options']
  >
): CPPNPopulation =>
  CPPNAlgorithm.createPopulation(
    createReproducer,
    evaluator,
    { neat: neatConfigOptions },
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  )
