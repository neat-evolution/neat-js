import type { Algorithm, InitConfig } from '@neat-evolution/core'
import { defaultNEATConfigOptions } from '@neat-evolution/core'
import type { CPPNGenome, CPPNGenomeOptions } from '@neat-evolution/cppn'
import { applyGenomeUpdate as applyCPPNGenomeUpdate } from '@neat-evolution/cppn'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import {
  createConfig as createNEATConfig,
  createState as createNEATState,
} from '@neat-evolution/neat'

import { createGenome } from './createGenome.js'
import { createPhenotype } from './createPhenotype.js'
import type { ESHyperNEATContext } from './ESHyperNEATContext.js'
import { defaultESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.js'

export const ESHyperNEATAlgorithm: Algorithm<ESHyperNEATContext> &
  PopulationCreator<ESHyperNEATContext> = {
  id: 'es-hyperneat',
  name: 'ES-HyperNEAT',
  moduleSpecifier: '@neat-evolution/es-hyperneat',
  defaultOptions: defaultESHyperNEATGenomeOptions,
  usesCPPNActivations: true,
  enableCustomState: false,
  createConfig: (factoryOptions) => createNEATConfig(factoryOptions),
  createGenome,
  createPhenotype,
  createState: () => createNEATState(),

  applyGenomeUpdate(genome, update) {
    applyCPPNGenomeUpdate(
      genome as unknown as CPPNGenome<CPPNGenomeOptions>,
      update,
      '@neat-evolution/es-hyperneat',
      { kind: 'root-cppn' }
    )
  },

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
