import { type Algorithm, assertOutputActivation } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { createConfig } from './createConfig.ts'
import { createGenome } from './createGenome.ts'
import { createPhenotype } from './createPhenotype.ts'
import { createState } from './createState.ts'
import type { NEATContext } from './NEATContext.ts'
import { defaultNEATGenomeOptions } from './NEATGenomeOptions.ts'

export const NEATAlgorithm: Algorithm<NEATContext> &
  PopulationCreator<NEATContext> = {
  id: 'neat',
  name: 'NEAT',
  defaultOptions: defaultNEATGenomeOptions,
  enableCustomState: false,
  createConfig,
  createGenome,
  createPhenotype,
  createState,

  createPopulation(
    createReproducer,
    evaluator,
    config,
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  ) {
    const initConfig = evaluator.environment.description
    assertOutputActivation(
      'outputActivation',
      genomeOptions.outputActivation,
      initConfig.outputs
    )
    const configProvider = NEATAlgorithm.createConfig(config)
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
