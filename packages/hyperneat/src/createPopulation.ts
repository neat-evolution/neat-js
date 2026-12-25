import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  Population,
  PopulationFactory,
  PopulationFactoryOptions,
  PopulationOptions,
  ReproducerFactory,
} from '@neat-evolution/evolution'

import { HyperNEATAlgorithm } from './HyperNEATAlgorithm.ts'
import type { HyperNEATContext } from './HyperNEATContext.ts'
import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'

export type HyperNEATPopulation = Population<HyperNEATContext>

export type HyperNEATReproducerFactory = ReproducerFactory<HyperNEATPopulation>

export const createPopulation: PopulationFactory<HyperNEATContext> = (
  createReproducer: HyperNEATReproducerFactory,
  evaluator: Evaluator,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: HyperNEATGenomeOptions,
  populationFactoryOptions?: PopulationFactoryOptions<
    HyperNEATContext['Config']['Data'],
    HyperNEATContext['State']['Data'],
    HyperNEATContext['Node']['HiddenData'],
    HyperNEATContext['Link']['Data'],
    HyperNEATContext['Genome']['FactoryOptions'],
    HyperNEATContext['Genome']['Options']
  >
): HyperNEATPopulation =>
  HyperNEATAlgorithm.createPopulation(
    createReproducer,
    evaluator,
    { neat: neatConfigOptions },
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  )
