import {
  type Algorithm,
  assertOutputActivation,
  type InitConfig,
} from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { createState as createNEATState } from '@neat-evolution/neat'

import { createConfig } from './createConfig.ts'
import { createGenome } from './createGenome.ts'
import { createPhenotype } from './createPhenotype.ts'
import type { HyperNEATContext } from './HyperNEATContext.ts'
import { defaultHyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'

export const HyperNEATAlgorithm: Algorithm<HyperNEATContext> &
  PopulationCreator<HyperNEATContext> = {
  id: 'hyperneat',
  name: 'HyperNEAT',
  defaultOptions: defaultHyperNEATGenomeOptions,
  enableCustomState: false,
  createConfig,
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
    const configProvider = HyperNEATAlgorithm.createConfig(config)
    // CPPN coordinate inputs: 4 inputs (x1, y1, x2, y2), 2 outputs (weight, bias)
    const cppnInitConfig: InitConfig = { inputs: 4, outputs: 2 }
    return new Population<HyperNEATContext>(
      createReproducer,
      evaluator,
      HyperNEATAlgorithm,
      configProvider,
      populationOptions,
      // `createPhenotype` needs the size of the task.
      { ...genomeOptions, initConfig: description },
      cppnInitConfig,
      populationFactoryOptions
    )
  },
}
