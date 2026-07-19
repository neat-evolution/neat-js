import { Activation } from '@neat-evolution/core'
import {
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import {
  defaultBackpropDESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
} from '@neat-evolution/des-hyperneat'
import {
  defaultBackpropESHyperNEATGenomeOptions,
  defaultESHyperNEATGenomeOptions,
} from '@neat-evolution/es-hyperneat'
import type { EvolutionSessionOptions } from '@neat-evolution/evolution-session'
import {
  defaultBackpropHyperNEATGenomeOptions,
  defaultHyperNEATGenomeOptions,
  type Point,
} from '@neat-evolution/hyperneat'
import {
  defaultBackpropNEATGenomeOptions,
  defaultNEATGenomeOptions,
} from '@neat-evolution/neat'
import type { DemoAlgorithm } from './demoMatrix.js'

export interface PolicyAlgorithmOptions {
  algorithm: DemoAlgorithm
  actionCount: number
  valueHead: boolean
  trainable: boolean
  hiddenLayerSizes?: number[]
  inputPoints?: Point[]
}

/** Shared policy/value-head defaults for step-based demos. */
export function createPolicyAlgorithmOptions(
  options: PolicyAlgorithmOptions
): EvolutionSessionOptions['algorithm'] {
  const outputActivation = options.valueHead
    ? ([
        [options.actionCount, Activation.Softmax],
        [1, Activation.Linear],
      ] as const)
    : ([[options.actionCount, Activation.Softmax]] as const)

  switch (options.algorithm) {
    case 'NEAT':
      return {
        name: options.algorithm,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropNEATGenomeOptions
            : defaultNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case 'CPPN':
      return {
        name: options.algorithm,
        genomeOptions: {
          ...defaultCPPNGenomeOptions,
          hiddenActivations: [...defaultCPPNNodeOptions.hiddenActivations],
          outputActivations: [Activation.Linear],
          standaloneOutputActivation: outputActivation,
        },
      }
    case 'HyperNEAT':
      return {
        name: options.algorithm,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropHyperNEATGenomeOptions
            : defaultHyperNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          hiddenLayerSizes: options.hiddenLayerSizes ?? [4, 4],
          ...(options.inputPoints == null
            ? {}
            : { inputConfig: options.inputPoints }),
          outputActivation,
        },
      }
    case 'ES-HyperNEAT':
      return {
        name: options.algorithm,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropESHyperNEATGenomeOptions
            : defaultESHyperNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...(options.inputPoints == null
            ? {}
            : { inputConfig: options.inputPoints }),
        },
      }
    case 'DES-HyperNEAT':
      return {
        name: options.algorithm,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropDESHyperNEATGenomeOptions
            : defaultDESHyperNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...(options.inputPoints == null
            ? {}
            : { inputConfig: [options.inputPoints] }),
        },
      }
  }
}
