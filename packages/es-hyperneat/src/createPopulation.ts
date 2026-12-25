import type { NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  Population,
  PopulationFactory,
  PopulationFactoryOptions,
  PopulationOptions,
  ReproducerFactory,
} from '@neat-evolution/evolution'

import { ESHyperNEATAlgorithm } from './ESHyperNEATAlgorithm.ts'
import type { ESHyperNEATContext } from './ESHyperNEATContext.ts'
import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.ts'

export type ESHyperNEATPopulation = Population<ESHyperNEATContext>

export type ESHyperNEATReproducerFactory =
  ReproducerFactory<ESHyperNEATPopulation>

export const createPopulation: PopulationFactory<ESHyperNEATContext> = (
  createReproducer: ESHyperNEATReproducerFactory,
  evaluator: Evaluator,
  neatConfigOptions: Partial<NEATConfigOptions>,
  populationOptions: PopulationOptions,
  genomeOptions: ESHyperNEATGenomeOptions,
  populationFactoryOptions?: PopulationFactoryOptions<
    ESHyperNEATContext['Config']['Data'],
    ESHyperNEATContext['State']['Data'],
    ESHyperNEATContext['Node']['HiddenData'],
    ESHyperNEATContext['Link']['Data'],
    ESHyperNEATContext['Genome']['FactoryOptions'],
    ESHyperNEATContext['Genome']['Options']
  >
): ESHyperNEATPopulation =>
  ESHyperNEATAlgorithm.createPopulation(
    createReproducer,
    evaluator,
    { neat: neatConfigOptions },
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  )
