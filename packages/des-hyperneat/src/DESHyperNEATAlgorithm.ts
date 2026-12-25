import { type Algorithm, defaultNEATConfigOptions } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { createConfig } from './createConfig.ts'
import { createGenome } from './createGenome.ts'
import { createPhenotype } from './createPhenotype.ts'
import { createState } from './createState.ts'
import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import { defaultDESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import { topologyInitConfig } from './topology/topologyInitConfig.ts'
import { defaultTopologyConfigOptions } from './TopologyConfigOptions.ts'

export const DESHyperNEATAlgorithm: Algorithm<DESHyperNEATContext> &
  PopulationCreator<DESHyperNEATContext> = {
  id: 'des-hyperneat',
  name: 'DES-HyperNEAT',
  defaultOptions: defaultDESHyperNEATGenomeOptions,
  enableCustomState: true,
  createConfig,
  createGenome,
  createPhenotype,
  createState,

  createPopulation(
    createReproducer,
    evaluator,
    configData,
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  ) {
    const configProvider = DESHyperNEATAlgorithm.createConfig(
      configData ?? {
        neat: defaultTopologyConfigOptions,
        cppn: defaultNEATConfigOptions,
      }
    )
    // capture the real initConfig for createPhenotype later
    genomeOptions.initConfig = evaluator.environment.description
    // choose initConfig based on topology config options
    const initConfig = topologyInitConfig(
      evaluator.environment.description,
      genomeOptions
    )
    return new Population<DESHyperNEATContext>(
      createReproducer,
      evaluator,
      DESHyperNEATAlgorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      initConfig,
      populationFactoryOptions
    )
  },
}
