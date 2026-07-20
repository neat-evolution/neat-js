import type { Algorithm, InitConfig } from '@neat-evolution/core'
import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  createGenome,
  createPhenotype,
  defaultESHyperNEATGenomeOptions,
  ESHyperNEATAlgorithm,
  type ESHyperNEATContext,
  type ESHyperNEATGenomeOptions,
} from '@neat-evolution/es-hyperneat'
import type { PopulationCreator } from '@neat-evolution/evolution'
import { Population } from '@neat-evolution/evolution'
import {
  createConfig as createNEATConfig,
  createState as createNEATState,
} from '@neat-evolution/neat'

import { ASTEROIDS_ACTION_COUNT } from './AsteroidsEnvironment.js'

export const SEPARATED_ACTOR_ES_HYPERNEAT_ALGORITHM_ID =
  'asteroids-separated-actor-es-hyperneat'
export const ASTEROIDS_SEPARATED_ACTOR_INITIAL_MUTATIONS = 500

/**
 * ES-HyperNEAT whose evolvable phenotype contains only the policy actor.
 *
 * The task still advertises actor + value outputs because PPO consumes both.
 * The matching executor module supplies the value output from a separate,
 * evaluation-local direct critic.
 */
export const SeparatedActorESHyperNEATAlgorithm: Algorithm<ESHyperNEATContext> &
  PopulationCreator<ESHyperNEATContext> = {
  id: SEPARATED_ACTOR_ES_HYPERNEAT_ALGORITHM_ID,
  name: 'ES-HyperNEAT actor with separate critic',
  moduleSpecifier:
    '@neat-evolution/demo/asteroids-separated-actor-es-hyperneat',
  defaultOptions: defaultESHyperNEATGenomeOptions,
  usesCPPNActivations: true,
  enableCustomState: false,
  createConfig: (factoryOptions) => createNEATConfig(factoryOptions),
  createGenome,
  createPhenotype,
  createState: () => createNEATState(),

  applyGenomeUpdate(genome, update) {
    ESHyperNEATAlgorithm.applyGenomeUpdate(genome, update)
  },

  createPopulation(
    createReproducer,
    evaluator,
    configData,
    populationOptions,
    genomeOptions,
    populationFactoryOptions
  ) {
    const description = evaluator.environment.description
    if (description.outputs !== ASTEROIDS_ACTION_COUNT + 1) {
      throw new Error(
        `Separated Asteroids actor requires ${ASTEROIDS_ACTION_COUNT + 1} task outputs, received ${description.outputs}`
      )
    }
    const actorOptions: ESHyperNEATGenomeOptions = {
      ...genomeOptions,
      initConfig: {
        inputs: description.inputs,
        outputs: ASTEROIDS_ACTION_COUNT,
      },
      outputActivation: [[ASTEROIDS_ACTION_COUNT, Activation.Softmax]],
    }
    const configProvider = SeparatedActorESHyperNEATAlgorithm.createConfig(
      configData ?? { neat: defaultNEATConfigOptions }
    )
    const cppnInitConfig: InitConfig = { inputs: 4, outputs: 2 }
    return new Population<ESHyperNEATContext>(
      createReproducer,
      evaluator,
      SeparatedActorESHyperNEATAlgorithm,
      configProvider,
      populationOptions,
      actorOptions,
      cppnInitConfig,
      populationFactoryOptions
    )
  },
}

export { createGenome, createPhenotype }
export const createConfig = SeparatedActorESHyperNEATAlgorithm.createConfig
export const createState = SeparatedActorESHyperNEATAlgorithm.createState
