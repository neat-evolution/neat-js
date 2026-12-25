import { type Algorithm, assertOutputActivation } from '@neat-evolution/core'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import { createConfig } from './createConfig.ts'
import { createGenome } from './createGenome.ts'
import { createPhenotype } from './createPhenotype.ts'
import { createState } from './createState.ts'
import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import { defaultDESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import { topologyInitConfig } from './topology/topologyInitConfig.ts'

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
    const configProvider = DESHyperNEATAlgorithm.createConfig(config)
    // `createPhenotype` needs the size of the task.
    const options = { ...genomeOptions, initConfig: description }
    return new Population<DESHyperNEATContext>(
      createReproducer,
      evaluator,
      DESHyperNEATAlgorithm,
      configProvider,
      populationOptions,
      options,
      topologyInitConfig(description, options),
      populationFactoryOptions
    )
  },
}
