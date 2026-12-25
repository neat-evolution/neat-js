import type { InitConfig, NEATConfigOptions } from '@neat-evolution/core'
import type { Evaluator } from '@neat-evolution/evaluator'
import type {
  PopulationFactoryOptions,
  PopulationOptions,
  ReproducerFactory,
} from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'

import { DESHyperNEATAlgorithm } from './DESHyperNEATAlgorithm.ts'
import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import { topologyInitConfig } from './topology/topologyInitConfig.ts'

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
): DESHyperNEATPopulation => {
  const configProvider = DESHyperNEATAlgorithm.createConfig({
    neat: neatConfigOptions,
    cppn: cppnConfigOptions,
  })

  // capture the real initConfig for createPhenotype later
  genomeOptions.initConfig = evaluator.environment.description

  // choose initConfig based on config options
  const initConfig: InitConfig = topologyInitConfig(
    evaluator.environment.description,
    genomeOptions
  )

  const population: DESHyperNEATPopulation =
    new Population<DESHyperNEATContext>(
      createReproducer,
      evaluator,
      DESHyperNEATAlgorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      initConfig,
      populationFactoryOptions
    )

  return population
}
