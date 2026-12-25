import type { Algorithm, InitConfig } from '@neat-evolution/core'
import { defaultNEATConfigOptions } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import {
  createConfig as createNEATConfig,
  createState as createNEATState,
} from '@neat-evolution/neat'

import { createGenome } from './createGenome.ts'
import { createPhenotype } from './createPhenotype.ts'
import type { ESHyperNEATContext } from './ESHyperNEATContext.ts'
import { defaultESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.ts'

export const ESHyperNEATAlgorithm: Algorithm<ESHyperNEATContext> &
  PopulationCreator<ESHyperNEATContext> = {
  id: 'es-hyperneat',
  name: 'ES-HyperNEAT',
  defaultOptions: defaultESHyperNEATGenomeOptions,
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
    const configProvider = ESHyperNEATAlgorithm.createConfig(
      configData ?? { neat: defaultNEATConfigOptions }
    )
    // capture the real initConfig for createPhenotype later
    genomeOptions.initConfig = evaluator.environment.description
    // CPPN coordinate inputs: 4 inputs (x1, y1, x2, y2), 2 outputs (weight, bias)
    const cppnInitConfig: InitConfig = { inputs: 4, outputs: 2 }
    return new Population<ESHyperNEATContext>(
      createReproducer,
      evaluator,
      ESHyperNEATAlgorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      cppnInitConfig,
      populationFactoryOptions
    )
  },
}
