import { Activation, type GenomeOptions } from '@neat-evolution/core'
import { defaultCPPNGenomeOptions } from '@neat-evolution/cppn'
import { defaultDESHyperNEATGenomeOptions } from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import type { AlgorithmName } from '@neat-evolution/evolution-session/algorithms'
import {
  createSubstrateCoordinateProfile,
  defaultHyperNEATGenomeOptions,
  type HyperNEATGenomeOptions,
  type Point,
} from '@neat-evolution/hyperneat'
import { defaultNEATGenomeOptions } from '@neat-evolution/neat'

/**
 * Scalar palette for the Iris CPPNs. It leaves out Exp and Square, whose
 * superlinear growth can overflow, and Step, and it adds Abs.
 */
export const IRIS_CPPN_ACTIVATIONS: readonly Activation[] = [
  Activation.None,
  Activation.Linear,
  Activation.ReLU,
  Activation.LeakyReLU,
  Activation.ELU,
  Activation.Sigmoid,
  Activation.Swish,
  Activation.HardSigmoid,
  Activation.Tanh,
  Activation.HardTanh,
  Activation.Gaussian,
  Activation.OffsetGaussian,
  Activation.GELU,
  Activation.Sine,
  Activation.Cos,
  Activation.Abs,
  Activation.Softsign,
  Activation.ClippedExp,
  Activation.Softplus,
  Activation.Mish,
]

/** Where ES-HyperNEAT and DES-HyperNEAT have the four inputs. */
export const IRIS_PROFILE_NAMES = ['grid', 'line'] as const
export type IrisAlgorithmProfileName = (typeof IRIS_PROFILE_NAMES)[number]

export function createIrisGenomeOptions(
  method: AlgorithmName,
  profile: IrisAlgorithmProfileName = 'grid'
): GenomeOptions {
  const outputActivation = [[3, Activation.Softmax]] as const
  const cppnOptions = {
    ...defaultCPPNGenomeOptions,
    hiddenActivations: [...IRIS_CPPN_ACTIVATIONS],
    outputActivations: [...IRIS_CPPN_ACTIVATIONS],
  }
  switch (method) {
    case 'NEAT':
      return {
        ...defaultNEATGenomeOptions,
        outputActivation,
      }
    case 'CPPN':
      return {
        ...cppnOptions,
        standaloneOutputActivation: outputActivation,
      }
    case 'HyperNEAT':
      return {
        ...defaultHyperNEATGenomeOptions,
        ...cppnOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation,
        hiddenLayerSizes: [4],
      }
    case 'ES-HyperNEAT':
      return {
        ...defaultESHyperNEATGenomeOptions,
        ...cppnOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation,
        inputConfig: profile === 'grid' ? createIrisGrid() : 'line',
      }
    case 'DES-HyperNEAT':
      return {
        ...defaultDESHyperNEATGenomeOptions,
        ...cppnOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation,
        inputConfig: profile === 'grid' ? [createIrisGrid()] : 'line',
      }
  }
}

export function createIrisHyperNEATSubstrateProfile() {
  return createSubstrateCoordinateProfile(
    4,
    3,
    createIrisGenomeOptions('HyperNEAT') as HyperNEATGenomeOptions
  )
}

export function parseIrisAlgorithmProfile(
  value: string | undefined
): IrisAlgorithmProfileName {
  if (value == null) return 'grid'
  if (IRIS_PROFILE_NAMES.includes(value as IrisAlgorithmProfileName)) {
    return value as IrisAlgorithmProfileName
  }
  throw new Error(
    `Unknown Iris algorithm profile: ${value}; expected ${IRIS_PROFILE_NAMES.join(', ')}`
  )
}

function createIrisGrid(): Point[] {
  return [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ]
}
