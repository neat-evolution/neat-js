import { Activation } from '@neat-evolution/core'
import { defaultCPPNGenomeOptions } from '@neat-evolution/cppn'
import {
  createDESHyperNEATDevelopmentProfile,
  type DESHyperNEATGenomeOptions,
  defaultDESHyperNEATGenomeOptions,
} from '@neat-evolution/des-hyperneat'
import {
  createESHyperNEATSearchProfile,
  defaultESHyperNEATGenomeOptions,
  type ESHyperNEATGenomeOptions,
} from '@neat-evolution/es-hyperneat'
import {
  createSubstrateCoordinateProfile,
  defaultHyperNEATGenomeOptions,
  type HyperNEATGenomeOptions,
  type Point,
} from '@neat-evolution/hyperneat'
import { defaultNEATGenomeOptions } from '@neat-evolution/neat'
import { type DemoOptions, Methods } from '../../demo.js'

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

export const IRIS_PROFILE_NAMES = [
  'vision-03',
  'grid',
  'paper-informed',
  'project-21',
] as const
export type IrisAlgorithmProfileName = (typeof IRIS_PROFILE_NAMES)[number]
export function createIrisAlgorithmOptions(
  method: Methods,
  profile: IrisAlgorithmProfileName = 'project-21'
): NonNullable<DemoOptions['algorithm']> {
  const outputActivation = [[3, Activation.Softmax]] as const
  const cppnOptions = {
    ...defaultCPPNGenomeOptions,
    hiddenActivations: [...IRIS_CPPN_ACTIVATIONS],
    outputActivations: [...IRIS_CPPN_ACTIVATIONS],
  }
  switch (method) {
    case Methods.NEAT:
      return {
        genomeOptions: {
          ...defaultNEATGenomeOptions,
          mutateHiddenBiasProbability: 0.3,
          mutateOutputBiasProbability: 0.3,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case Methods.CPPN:
      return {
        genomeOptions: {
          ...cppnOptions,
          standaloneOutputActivation: outputActivation,
        },
      }
    case Methods.HyperNEAT:
      return {
        genomeOptions: {
          ...defaultHyperNEATGenomeOptions,
          ...cppnOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          hiddenLayerSizes: [4],
        },
      }
    case Methods.ES_HyperNEAT:
      return {
        genomeOptions: {
          ...defaultESHyperNEATGenomeOptions,
          ...cppnOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...createIrisESProfileOptions(profile),
        },
      }
    case Methods.DES_HyperNEAT:
      return {
        genomeOptions: {
          ...defaultDESHyperNEATGenomeOptions,
          ...cppnOptions,
          useBias: true,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          maxDiscoveries: 16,
          maxOutgoing: 8,
          ...createIrisDESProfileOptions(profile),
        },
      }
  }
}

export function createIrisHyperNEATSubstrateProfile() {
  const algorithm = createIrisAlgorithmOptions(Methods.HyperNEAT)
  return createSubstrateCoordinateProfile(
    4,
    3,
    algorithm.genomeOptions as HyperNEATGenomeOptions
  )
}

export function createIrisESHyperNEATSearchProfile(
  profile: IrisAlgorithmProfileName = 'project-21'
) {
  const algorithm = createIrisAlgorithmOptions(Methods.ES_HyperNEAT, profile)
  return createESHyperNEATSearchProfile(
    4,
    3,
    algorithm.genomeOptions as ESHyperNEATGenomeOptions
  )
}

export function createIrisDESHyperNEATDevelopmentProfile(
  profile: IrisAlgorithmProfileName = 'project-21'
) {
  const algorithm = createIrisAlgorithmOptions(Methods.DES_HyperNEAT, profile)
  return createDESHyperNEATDevelopmentProfile(
    4,
    3,
    algorithm.genomeOptions as DESHyperNEATGenomeOptions
  )
}

export function parseIrisAlgorithmProfile(
  value: string | undefined
): IrisAlgorithmProfileName {
  if (value == null) return 'project-21'
  if (IRIS_PROFILE_NAMES.includes(value as IrisAlgorithmProfileName)) {
    return value as IrisAlgorithmProfileName
  }
  throw new Error(
    `Unknown Iris algorithm profile: ${value}; expected ${IRIS_PROFILE_NAMES.join(', ')}`
  )
}

function createIrisESProfileOptions(
  profile: IrisAlgorithmProfileName
): Partial<ESHyperNEATGenomeOptions> {
  if (profile === 'vision-03') return { inputConfig: 'line' }
  if (profile === 'paper-informed' || profile === 'project-21') {
    return {
      inputConfig: createIrisGrid(),
      varianceThreshold: 0.03,
      divisionThreshold: 0.03,
      bandThreshold: 0.3,
    }
  }
  return { inputConfig: createIrisGrid() }
}

function createIrisDESProfileOptions(
  profile: IrisAlgorithmProfileName
): Partial<DESHyperNEATGenomeOptions> {
  if (profile === 'vision-03') return { inputConfig: 'line' }
  if (profile === 'grid') return { inputConfig: [createIrisGrid()] }
  return {
    inputConfig: [createIrisGrid()],
    varianceThreshold: 0.5,
    divisionThreshold: 0.05,
    bandThreshold: 0,
    staticSubstrateDepth: 0,
    maxHiddenSubstrateDepth: 0,
    enableIdentityMapping: false,
  }
}

function createIrisGrid(): Point[] {
  return [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ]
}
