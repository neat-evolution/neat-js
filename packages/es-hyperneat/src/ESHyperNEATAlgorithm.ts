import { type Algorithm, assertOutputActivation } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { createConfig as createHyperNEATConfig } from '@neat-evolution/hyperneat'
import { createState as createNEATState } from '@neat-evolution/neat'

import { cppnInitConfig } from './cppn.ts'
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
  createConfig: (factoryOptions) => createHyperNEATConfig(factoryOptions),
  createGenome,
  createPhenotype,
  createState: () => createNEATState(),

  createPopulation(
    createReproducer,
    evaluator,
    config,
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  ) {
    const { description } = evaluator.environment
    assertOutputActivation(
      'outputActivation',
      genomeOptions.outputActivation,
      description.outputs
    )
    const configProvider = ESHyperNEATAlgorithm.createConfig(config)
    return new Population<ESHyperNEATContext>(
      createReproducer,
      evaluator,
      ESHyperNEATAlgorithm,
      configProvider,
      populationOptions,
      // `createPhenotype` needs the size of the task.
      { ...genomeOptions, initConfig: description },
      cppnInitConfig,
      populationFactoryOptions
    )
  },
}
