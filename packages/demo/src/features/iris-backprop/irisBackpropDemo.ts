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
} from '@neat-evolution/hyperneat'
import { defaultBackpropNEATGenomeOptions } from '@neat-evolution/neat'
import type { OptimizerConfig } from '@neat-evolution/optimizer'
import { type DemoOptions, demo, Methods } from '../../demo.js'

export type IrisBackpropInheritance = 'baldwinian' | 'lamarckian'
export const IRIS_BACKPROP_CLIP_GLOBAL_NORM = 10

export interface IrisBackpropDemoOptions extends Omit<DemoOptions, 'learner'> {
  inheritance?: IrisBackpropInheritance
  optimizer?: OptimizerConfig
  epochs?: number
  batchSize?: number
}

export function createIrisAlgorithmOptions(
  method: Methods,
  options: { enableBackprop: boolean }
): NonNullable<DemoOptions['algorithm']> {
  const outputActivation = [[3, Activation.Softmax]] as const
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

export function createIrisESHyperNEATSearchProfile() {
  const algorithm = createIrisAlgorithmOptions(Methods.ES_HyperNEAT, {
    enableBackprop: true,
  })
  return createESHyperNEATSearchProfile(
    4,
    3,
    algorithm.genomeOptions as ESHyperNEATGenomeOptions
  )
}

export function createIrisDESHyperNEATDevelopmentProfile() {
  const algorithm = createIrisAlgorithmOptions(Methods.DES_HyperNEAT, {
    enableBackprop: true,
  })
  return createDESHyperNEATDevelopmentProfile(
    4,
    3,
    algorithm.genomeOptions as DESHyperNEATGenomeOptions
  )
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
      selectionSplit: 'training',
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
      validationFraction: 0,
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
