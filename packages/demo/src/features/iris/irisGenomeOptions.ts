import { Activation, type GenomeOptions } from '@neat-evolution/core'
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

/** Where ES-HyperNEAT and DES-HyperNEAT have the four inputs. */
export const IRIS_PROFILE_NAMES = ['grid', 'line'] as const
export type IrisAlgorithmProfileName = (typeof IRIS_PROFILE_NAMES)[number]

export function createIrisGenomeOptions(
  method: AlgorithmName,
  profile: IrisAlgorithmProfileName = 'grid'
): GenomeOptions {
  const outputActivation = [[3, Activation.Softmax]] as const
  switch (method) {
    case 'NEAT':
      return {
        ...defaultNEATGenomeOptions,
        outputActivation,
      }
    case 'CPPN':
      return { standaloneOutputActivation: outputActivation }
    case 'HyperNEAT':
      return {
        ...defaultHyperNEATGenomeOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation,
        hiddenLayerSizes: [4],
      }
    case 'ES-HyperNEAT':
      return {
        ...defaultESHyperNEATGenomeOptions,
        hiddenActivation: Activation.Tanh,
        outputActivation,
        inputConfig: profile === 'grid' ? createIrisGrid() : 'line',
      }
    case 'DES-HyperNEAT':
      return {
        ...defaultDESHyperNEATGenomeOptions,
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
