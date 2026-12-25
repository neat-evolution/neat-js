import {
  type Algorithm,
  assertOutputActivation,
  type InitConfig,
} from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { createConfig as createHyperNEATConfig } from '@neat-evolution/hyperneat'
import { createState as createNEATState } from '@neat-evolution/neat'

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
    // CPPN coordinate inputs: 4 inputs (x1, y1, x2, y2), 2 outputs (weight, bias)
    const cppnInitConfig: InitConfig = { inputs: 4, outputs: 2 }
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
