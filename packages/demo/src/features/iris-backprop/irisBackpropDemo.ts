import type { AlgorithmContext } from '@neat-evolution/core'
import { Activation } from '@neat-evolution/core'
import { defaultBackpropCPPNGenomeOptions } from '@neat-evolution/cppn'
import {
  createDESHyperNEATDevelopmentProfile,
  type DESHyperNEATGenomeOptions,
  defaultBackpropDESHyperNEATGenomeOptions,
} from '@neat-evolution/des-hyperneat'
import {
  createESHyperNEATSearchProfile,
  defaultBackpropESHyperNEATGenomeOptions,
  type ESHyperNEATGenomeOptions,
} from '@neat-evolution/es-hyperneat'
import type { Organism } from '@neat-evolution/evolution'
import {
  createModuleLearnerConfig,
  type EvolutionSessionOptions,
} from '@neat-evolution/evolution-session'
import {
  createSubstrateCoordinateProfile,
  defaultBackpropHyperNEATGenomeOptions,
  type HyperNEATGenomeOptions,
  type Point,
} from '@neat-evolution/hyperneat'
import { defaultBackpropNEATGenomeOptions } from '@neat-evolution/neat'
import type { OptimizerConfig } from '@neat-evolution/optimizer'
import { type DemoOptions, demo, Methods } from '../../demo.js'

export type IrisBackpropInheritance = 'baldwinian' | 'lamarckian'
export const IRIS_PROFILE_NAMES = [
  'vision-03',
  'grid',
  'paper-informed',
  'project-21',
] as const
export type IrisAlgorithmProfileName = (typeof IRIS_PROFILE_NAMES)[number]
export const IRIS_BACKPROP_CLIP_GLOBAL_NORM = 10

export interface IrisBackpropDemoOptions extends Omit<DemoOptions, 'learner'> {
  inheritance?: IrisBackpropInheritance
  optimizer?: OptimizerConfig
  epochs?: number
  batchSize?: number
}

export function createIrisAlgorithmOptions(
  method: Methods,
  options: {
    enableBackprop: boolean
    profile?: IrisAlgorithmProfileName
  }
): NonNullable<DemoOptions['algorithm']> {
  const outputActivation = [[3, Activation.Softmax]] as const
  const profile = options.profile ?? 'project-21'
  switch (method) {
    case Methods.NEAT:
      return {
        genomeOptions: {
          ...defaultBackpropNEATGenomeOptions,
          enableBackprop: options.enableBackprop,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case Methods.CPPN:
      return {
        genomeOptions: {
          ...defaultBackpropCPPNGenomeOptions,
          standaloneOutputActivation: outputActivation,
        },
      }
    case Methods.HyperNEAT:
      return {
        genomeOptions: {
          ...defaultBackpropHyperNEATGenomeOptions,
          enableBackprop: options.enableBackprop,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          hiddenLayerSizes: [4],
        },
      }
    case Methods.ES_HyperNEAT:
      return {
        genomeOptions: {
          ...defaultBackpropESHyperNEATGenomeOptions,
          enableBackprop: options.enableBackprop,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          ...createIrisESProfileOptions(profile),
        },
      }
    case Methods.DES_HyperNEAT:
      return {
        genomeOptions: {
          ...defaultBackpropDESHyperNEATGenomeOptions,
          enableBackprop: options.enableBackprop,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          maxDiscoveries: 16,
          maxOutgoing: 8,
          ...createIrisDESProfileOptions(profile),
        },
      }
  }
}

export function createIrisBackpropAlgorithmOptions(
  method: Methods
): NonNullable<DemoOptions['algorithm']> {
  return createIrisAlgorithmOptions(method, { enableBackprop: true })
}

export function createIrisHyperNEATSubstrateProfile() {
  const algorithm = createIrisAlgorithmOptions(Methods.HyperNEAT, {
    enableBackprop: true,
  })
  return createSubstrateCoordinateProfile(
    4,
    3,
    algorithm.genomeOptions as HyperNEATGenomeOptions
  )
}

export function createIrisESHyperNEATSearchProfile(
  profile: IrisAlgorithmProfileName = 'project-21'
) {
  const algorithm = createIrisAlgorithmOptions(Methods.ES_HyperNEAT, {
    enableBackprop: true,
    profile,
  })
  return createESHyperNEATSearchProfile(
    4,
    3,
    algorithm.genomeOptions as ESHyperNEATGenomeOptions
  )
}

export function createIrisDESHyperNEATDevelopmentProfile(
  profile: IrisAlgorithmProfileName = 'project-21'
) {
  const algorithm = createIrisAlgorithmOptions(Methods.DES_HyperNEAT, {
    enableBackprop: true,
    profile,
  })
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

export function createIrisBackpropLearner(options: {
  inheritance: IrisBackpropInheritance
  optimizer: OptimizerConfig
  epochs: number
  batchSize?: number
}): NonNullable<EvolutionSessionOptions['learner']> {
  return createModuleLearnerConfig({
    moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
    inheritance: options.inheritance,
    options: {
      optimizer: options.optimizer,
      epochs: options.epochs,
      ...(options.batchSize == null ? {} : { batchSize: options.batchSize }),
      selectionSplit: 'validation',
    },
  })
}

/** Iris supervised-learning integration demo for every built-in algorithm. */
export async function irisBackpropDemo(
  options: IrisBackpropDemoOptions = {}
): Promise<Organism<AlgorithmContext> | undefined> {
  const {
    algorithm,
    inheritance = 'lamarckian',
    optimizer = {
      kind: 'sgd',
      learningRate: 0.01,
      reduction: 'mean',
      clipGlobalNorm: IRIS_BACKPROP_CLIP_GLOBAL_NORM,
    },
    epochs = 5,
    batchSize,
    ...demoOptions
  } = options
  const method = demoOptions.method ?? Methods.NEAT

  return demo({
    ...demoOptions,
    datasetOptions: {
      validationFraction: 0.2,
      testFraction: 0.2,
      stratify: true,
      standardizeInputs: true,
      ...(demoOptions.datasetOptions ?? {}),
    },
    method,
    algorithm: {
      ...createIrisAlgorithmOptions(method, { enableBackprop: true }),
      ...(algorithm ?? {}),
    },
    ...(options.evaluation == null ? {} : { evaluation: options.evaluation }),
    learner: createIrisBackpropLearner({
      inheritance,
      optimizer,
      epochs,
      ...(batchSize == null ? {} : { batchSize }),
    }),
  })
}
