import type { AlgorithmContext } from '@neat-evolution/core'
import { Activation } from '@neat-evolution/core'
import {
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import { defaultBackpropDESHyperNEATGenomeOptions } from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import type { Organism } from '@neat-evolution/evolution'
import type { EvolutionSessionOptions } from '@neat-evolution/evolution-session'
import { defaultHyperNEATGenomeOptions } from '@neat-evolution/hyperneat'
import { defaultBackpropNEATGenomeOptions } from '@neat-evolution/neat'
import type { OptimizerConfig } from '@neat-evolution/optimizer'
import { type DemoOptions, demo, Methods } from '../../demo.js'

export type IrisBackpropInheritance = 'baldwinian' | 'lamarckian'

export interface IrisBackpropDemoOptions extends Omit<DemoOptions, 'learner'> {
  inheritance?: IrisBackpropInheritance
  optimizer?: OptimizerConfig
  epochs?: number
}

export function createIrisBackpropAlgorithmOptions(
  method: Methods
): NonNullable<DemoOptions['algorithm']> {
  const outputActivation = [[3, Activation.Softmax]] as const
  switch (method) {
    case Methods.NEAT:
      return {
        genomeOptions: {
          ...defaultBackpropNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case Methods.CPPN:
      return {
        genomeOptions: {
          ...defaultCPPNGenomeOptions,
          hiddenActivations: [...defaultCPPNNodeOptions.hiddenActivations],
          outputActivations: [Activation.Sigmoid],
        },
      }
    case Methods.HyperNEAT:
      return {
        genomeOptions: {
          ...defaultHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
          hiddenLayerSizes: [4],
        },
      }
    case Methods.ES_HyperNEAT:
      return {
        genomeOptions: {
          ...defaultESHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
    case Methods.DES_HyperNEAT:
      return {
        genomeOptions: {
          ...defaultBackpropDESHyperNEATGenomeOptions,
          hiddenActivation: Activation.Tanh,
          outputActivation,
        },
      }
  }
}

export function createIrisBackpropLearner(options: {
  inheritance: IrisBackpropInheritance
  optimizer: OptimizerConfig
  epochs: number
}): NonNullable<EvolutionSessionOptions['learner']> {
  return {
    kind: 'module',
    moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
    inheritance: options.inheritance,
    options: {
      optimizer: options.optimizer,
      epochs: options.epochs,
    },
  }
}

/** Iris supervised-learning integration demo for every built-in algorithm. */
export async function irisBackpropDemo(
  options: IrisBackpropDemoOptions = {}
): Promise<Organism<AlgorithmContext> | undefined> {
  const {
    algorithm,
    inheritance = 'lamarckian',
    optimizer = { kind: 'sgd', learningRate: 0.01 },
    epochs = 5,
    ...demoOptions
  } = options
  const method = demoOptions.method ?? Methods.NEAT

  return demo({
    ...demoOptions,
    method,
    algorithm: {
      ...createIrisBackpropAlgorithmOptions(method),
      ...(algorithm ?? {}),
    },
    evaluation: {
      ...options.evaluation,
      backend: {
        kind: 'workers',
        ...options.evaluation?.backend,
        executorModuleSpecifier: '@neat-evolution/executor/backprop',
      },
    },
    learner: createIrisBackpropLearner({
      inheritance,
      optimizer,
      epochs,
    }),
  })
}
