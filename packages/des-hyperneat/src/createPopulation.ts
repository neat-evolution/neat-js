import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  Population,
  PopulationFactoryOptions,
  PopulationOptions,
  ReproducerFactory,
} from '@neat-evolution/evolution'

import { DESHyperNEATAlgorithm } from './DESHyperNEATAlgorithm.ts'
import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'

export type DESHyperNEATPopulation = Population<DESHyperNEATContext>

export type DESHyperNEATReproducerFactory =
  ReproducerFactory<DESHyperNEATPopulation>

// FIXME: not a valid PopulationFactory
export const createPopulation = (
  createReproducer: DESHyperNEATReproducerFactory,
  evaluator: Evaluator,
  neatConfigOptions: Partial<NEATConfigOptions>,
  cppnConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: DESHyperNEATGenomeOptions,
  populationFactoryOptions?: PopulationFactoryOptions<
    DESHyperNEATContext['Config']['Data'],
    DESHyperNEATContext['State']['Data'],
    DESHyperNEATContext['Node']['HiddenData'],
    DESHyperNEATContext['Link']['Data'],
    DESHyperNEATContext['Genome']['FactoryOptions'],
    DESHyperNEATContext['Genome']['Options']
  >
): DESHyperNEATPopulation =>
  DESHyperNEATAlgorithm.createPopulation(
    createReproducer,
    evaluator,
    { neat: neatConfigOptions, cppn: cppnConfigOptions },
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  )
