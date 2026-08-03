import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  defaultBackpropESHyperNEATGenomeOptions,
  ESHyperNEATAlgorithm,
} from '@neat-evolution/es-hyperneat'
import {
  type CompositeConfigData,
  type CompositeGenomeOptions,
  createCompositeAlgorithm,
} from '@neat-evolution/evolution'
import {
  defaultBackpropNEATGenomeOptions,
  NEATAlgorithm,
} from '@neat-evolution/neat'

import {
  ASTEROIDS_ACTION_COUNT,
  ASTEROIDS_POLICY_INPUT_COUNT,
} from './AsteroidsEnvironment.js'
import { createAsteroidsPolicyInputPoints } from './AsteroidsPolicyObservation.js'

export const ASTEROIDS_COMPOSITE_ACTOR_KEY = 'actor'
export const ASTEROIDS_COMPOSITE_CRITIC_KEY = 'critic'
export const ASTEROIDS_COMPOSITE_ALGORITHM_ID =
  'asteroids-composite-actor-critic'

const defaultConfig: CompositeConfigData = {
  neat: defaultNEATConfigOptions,
  version: 1,
  components: [
    {
      key: ASTEROIDS_COMPOSITE_ACTOR_KEY,
      algorithmId: ESHyperNEATAlgorithm.id,
      configData: { neat: defaultNEATConfigOptions },
    },
    {
      key: ASTEROIDS_COMPOSITE_CRITIC_KEY,
      algorithmId: NEATAlgorithm.id,
      configData: { neat: defaultNEATConfigOptions },
    },
  ],
}

const defaultOptions: CompositeGenomeOptions = {
  version: 1,
  components: [
    {
      key: ASTEROIDS_COMPOSITE_ACTOR_KEY,
      algorithmId: ESHyperNEATAlgorithm.id,
      genomeOptions: {
        ...defaultBackpropESHyperNEATGenomeOptions,
        initConfig: {
          inputs: ASTEROIDS_POLICY_INPUT_COUNT,
          outputs: ASTEROIDS_ACTION_COUNT,
        },
        inputConfig: createAsteroidsPolicyInputPoints(),
        outputActivation: [[ASTEROIDS_ACTION_COUNT, Activation.Softmax]],
      },
      initConfig: { inputs: 4, outputs: 2 },
    },
    {
      key: ASTEROIDS_COMPOSITE_CRITIC_KEY,
      algorithmId: NEATAlgorithm.id,
      genomeOptions: {
        ...defaultBackpropNEATGenomeOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation: [[1, Activation.Linear]],
      },
      initConfig: { inputs: ASTEROIDS_POLICY_INPUT_COUNT, outputs: 1 },
    },
  ],
}

export const AsteroidsCompositeActorCriticAlgorithm = createCompositeAlgorithm({
  id: ASTEROIDS_COMPOSITE_ALGORITHM_ID,
  name: 'Asteroids ES-HyperNEAT actor + NEAT critic',
  moduleSpecifier:
    '@neat-evolution/demo/asteroids-composite-actor-critic-algorithm',
  components: [
    { key: ASTEROIDS_COMPOSITE_ACTOR_KEY, algorithm: ESHyperNEATAlgorithm },
    { key: ASTEROIDS_COMPOSITE_CRITIC_KEY, algorithm: NEATAlgorithm },
  ],
  defaultConfig,
  defaultOptions,
})

export const createConfig = AsteroidsCompositeActorCriticAlgorithm.createConfig
export const createState = AsteroidsCompositeActorCriticAlgorithm.createState
export const createGenome = AsteroidsCompositeActorCriticAlgorithm.createGenome
export const createPhenotype =
  AsteroidsCompositeActorCriticAlgorithm.createPhenotype
