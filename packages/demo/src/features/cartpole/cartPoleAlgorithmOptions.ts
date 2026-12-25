import { Activation } from '@neat-evolution/core'
import {
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import { defaultDESHyperNEATGenomeOptions } from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import type { EvolutionSessionOptions } from '@neat-evolution/evolution-session'
import { defaultHyperNEATGenomeOptions } from '@neat-evolution/hyperneat'
import { defaultNEATGenomeOptions } from '@neat-evolution/neat'
import type { DemoAlgorithm } from '../harness/demoMatrix.js'
import { CART_POLE_ACTION_COUNT } from './CartPole.js'

/** Algorithm options with one softmax group over the CartPole actions. */
export function createCartPoleAlgorithmOptions(
  algorithm: DemoAlgorithm
): EvolutionSessionOptions['algorithm'] {
  const outputActivation = [
    [CART_POLE_ACTION_COUNT, Activation.Softmax],
  ] as const

  switch (algorithm) {
    case 'NEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case 'CPPN':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultCPPNGenomeOptions,
          hiddenActivations: [...defaultCPPNNodeOptions.hiddenActivations],
          outputActivations: [Activation.Linear],
          standaloneOutputActivation: outputActivation,
        },
      }
    case 'HyperNEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          hiddenLayerSizes: [4, 4],
          outputActivation,
        },
      }
    case 'ES-HyperNEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultESHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case 'DES-HyperNEAT':
      return {
        name: algorithm,
        genomeOptions: {
          ...defaultDESHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
  }
}
