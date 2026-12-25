import type { Algorithm } from '@neat-evolution/core'
import { defaultNEATConfigOptions } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import {
  createConfig as createNEATConfig,
  createState as createNEATState,
} from '@neat-evolution/neat'
import type { CPPNContext } from './CPPNContext.ts'
import { defaultCPPNGenomeOptions } from './CPPNGenomeOptions.ts'
import { createGenome } from './createGenome.ts'
import { createPhenotype } from './createPhenotype.ts'

export const CPPNAlgorithm: Algorithm<CPPNContext> &
  PopulationCreator<CPPNContext> = {
  id: 'cppn',
  name: 'CPPN',
  defaultOptions: defaultCPPNGenomeOptions,
  enableCustomState: false,
  createConfig: (factoryOptions) => createNEATConfig(factoryOptions),
  createGenome,
  createPhenotype,
  createState: () => createNEATState(),

  createPopulation(
    createReproducer,
    evaluator,
    configData,
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  ) {
    const configProvider = CPPNAlgorithm.createConfig(
      configData ?? { neat: defaultNEATConfigOptions }
    )
    const initConfig = evaluator.environment.description
    return new Population<CPPNContext>(
      createReproducer,
      evaluator,
      CPPNAlgorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      initConfig,
      populationFactoryOptions
    )
  },
}
