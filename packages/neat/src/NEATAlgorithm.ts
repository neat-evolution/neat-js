import type { Algorithm } from '@neat-evolution/core'
import { defaultNEATConfigOptions } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { applyGenomeUpdate } from './applyGenomeUpdate.js'
import { createConfig } from './createConfig.js'
import { createGenome } from './createGenome.js'
import { createPhenotype } from './createPhenotype.js'
import { createState } from './createState.js'
import type { NEATContext } from './NEATContext.js'
import { defaultNEATGenomeOptions } from './NEATGenomeOptions.js'

export const NEATAlgorithm: Algorithm<NEATContext> &
  PopulationCreator<NEATContext> = {
  id: 'neat',
  name: 'NEAT',
  moduleSpecifier: '@neat-evolution/neat',
  defaultOptions: defaultNEATGenomeOptions,
  usesCPPNActivations: false,
  enableCustomState: false,
  createConfig,
  createGenome,
  createPhenotype,
  createState,
  applyGenomeUpdate,

  createPopulation(
    createReproducer,
    evaluator,
    configData,
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  ) {
    const configProvider = NEATAlgorithm.createConfig(
      configData ?? { neat: defaultNEATConfigOptions }
    )
    const initConfig = evaluator.environment.description
    return new Population<NEATContext>(
      createReproducer,
      evaluator,
      NEATAlgorithm,
      configProvider,
      populationOptions,
      genomeOptions,
      initConfig,
      populationFactoryOptions
    )
  },
}
