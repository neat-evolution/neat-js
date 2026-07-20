import { Activation, defaultNEATConfigOptions } from '@neat-evolution/core'
import {
  defaultBackpropCPPNGenomeOptions,
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import {
  defaultBackpropDESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
  defaultTopologyConfigOptions,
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
  variation?: PolicyVariationProfile
}

export const POLICY_VARIATION_PROFILES = [
  'standard',
  'asexual',
  'learning-stable',
  'inheritance-only',
] as const

export type PolicyVariationProfile = (typeof POLICY_VARIATION_PROFILES)[number]

/**
 * Genetic controls used to distinguish learning loss at crossover and
 * offspring mutation boundaries. These profiles preserve ordinary population
 * initialization and do not change the task-facing phenotype contract.
 */
export function createPolicyPopulationOptions(
  variation: PolicyVariationProfile,
  populationSize: number
): NonNullable<EvolutionSessionOptions['population']> {
  return {
    options: {
      populationSize,
      ...(variation === 'standard'
        ? {}
        : {
            asexualReproductionProbability: 1,
            interspeciesReproductionProbability: 0,
            ...(variation === 'inheritance-only'
              ? { mutateOffspring: false }
              : {}),
          }),
    },
  }
}

/** Shared policy/value-head defaults for step-based demos. */
export function createPolicyAlgorithmOptions(
  options: PolicyAlgorithmOptions
): EvolutionSessionOptions['algorithm'] {
  const variation = options.variation ?? 'standard'
  const configData = createPolicyConfigData(options.algorithm, variation)
  const numericMutation = createNumericMutationOptions(
    options.algorithm,
    variation
  )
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
        ...configData,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropNEATGenomeOptions
            : defaultNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...numericMutation,
        },
      }
    case 'CPPN':
      return {
        name: options.algorithm,
        ...configData,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropCPPNGenomeOptions
            : defaultCPPNGenomeOptions),
          hiddenActivations: [
            ...(options.trainable
              ? defaultBackpropCPPNGenomeOptions.hiddenActivations
              : defaultCPPNNodeOptions.hiddenActivations),
          ],
          outputActivations: [Activation.Linear],
          standaloneOutputActivation: outputActivation,
          ...numericMutation,
        },
      }
    case 'HyperNEAT':
      return {
        name: options.algorithm,
        ...configData,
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
          ...numericMutation,
        },
      }
    case 'ES-HyperNEAT':
      return {
        name: options.algorithm,
        ...configData,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropESHyperNEATGenomeOptions
            : defaultESHyperNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...numericMutation,
          ...(options.inputPoints == null
            ? {}
            : { inputConfig: options.inputPoints }),
        },
      }
    case 'DES-HyperNEAT':
      return {
        name: options.algorithm,
        ...configData,
        genomeOptions: {
          ...(options.trainable
            ? defaultBackpropDESHyperNEATGenomeOptions
            : defaultDESHyperNEATGenomeOptions),
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...numericMutation,
          ...(options.inputPoints == null
            ? {}
            : { inputConfig: [options.inputPoints] }),
        },
      }
  }
}

function createPolicyConfigData(
  algorithm: DemoAlgorithm,
  variation: PolicyVariationProfile
):
  | Pick<EvolutionSessionOptions['algorithm'], 'configData'>
  | Record<string, never> {
  if (variation !== 'learning-stable') return {}
  const cppn = {
    ...defaultNEATConfigOptions,
    mutateLinkWeightProbability: 0.1,
    mutateLinkWeightSize: 0.03,
  }
  return algorithm === 'DES-HyperNEAT'
    ? {
        configData: {
          neat: defaultTopologyConfigOptions,
          cppn,
        } as never,
      }
    : { configData: { neat: cppn } as never }
}

function createNumericMutationOptions(
  algorithm: DemoAlgorithm,
  variation: PolicyVariationProfile
): Record<string, number> {
  if (variation !== 'learning-stable') return {}
  return {
    mutateHiddenBiasProbability: 0.1,
    mutateHiddenBiasSize: 0.01,
    mutateOutputBiasProbability: 0.1,
    mutateOutputBiasSize: 0.01,
    ...(algorithm === 'NEAT'
      ? {}
      : {
          mutateHiddenActivationProbability: 0.01,
          mutateOutputActivationProbability: 0,
        }),
  }
}
