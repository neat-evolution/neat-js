import type { AlgorithmContext } from '@neat-evolution/core'
import { Activation } from '@neat-evolution/core'
import {
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import { defaultBackpropDESHyperNEATGenomeOptions } from '@neat-evolution/des-hyperneat'
import { defaultESHyperNEATGenomeOptions } from '@neat-evolution/es-hyperneat'
import type { Organism } from '@neat-evolution/evolution'
import type { EvolutionManagerOptions } from '@neat-evolution/evolution-manager'
import { defaultHyperNEATGenomeOptions } from '@neat-evolution/hyperneat'
import { defaultBackpropNEATGenomeOptions } from '@neat-evolution/neat'
import { type DemoOptions, demo, Methods } from '../../demo.js'

export type IrisBackpropInheritance = 'baldwinian' | 'lamarckian'

export interface IrisBackpropDemoOptions
  extends Omit<DemoOptions, 'execution'> {
  inheritance?: IrisBackpropInheritance
  learningRate?: number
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

export function createIrisBackpropExecutionOptions(options: {
  inheritance: IrisBackpropInheritance
  learningRate: number
  epochs: number
}): NonNullable<EvolutionManagerOptions['execution']> {
  return {
    createExecutionManager: '@neat-evolution/execution-manager/backprop',
    executionManagerFactoryOptions: {
      learningRate: options.learningRate,
      epochs: options.epochs,
      isLamarckian: options.inheritance === 'lamarckian',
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
    learningRate = 0.01,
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
      options: {
        ...options.evaluation?.options,
        createExecutorPathname: '@neat-evolution/executor/backprop',
      },
    },
    execution: createIrisBackpropExecutionOptions({
      inheritance,
      learningRate,
      epochs,
    }),
  })
}
