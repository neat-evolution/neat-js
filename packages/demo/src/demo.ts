import {
  Activation,
  type AlgorithmContext,
  defaultNEATConfigOptions,
} from '@neat-evolution/core'
import {
  defaultCPPNGenomeOptions,
  defaultCPPNNodeOptions,
} from '@neat-evolution/cppn'
import {
  DatasetEnvironment,
  type DatasetOptions,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import {
  defaultDESHyperNEATGenomeOptions,
  defaultTopologyConfigOptions,
} from '@neat-evolution/des-hyperneat'
import type { Organism } from '@neat-evolution/evolution'
import {
  createModuleEvaluationTaskConfig,
  EvolutionSession,
  type EvolutionSessionOptions,
} from '@neat-evolution/evolution-session'
import type { RNG } from '@neat-evolution/utils'

export enum Methods {
  NEAT = 'NEAT',
  CPPN = 'CPPN',
  HyperNEAT = 'HyperNEAT',
  ES_HyperNEAT = 'ES-HyperNEAT',
  DES_HyperNEAT = 'DES-HyperNEAT',
}

export const method = Methods.DES_HyperNEAT

type ErasedSessionConfig = Pick<EvolutionSessionOptions, 'algorithm'>

/** Build algorithm-specific config fields for EvolutionSessionOptions.
 *  Type-erased: each algorithm has a specific Ctx, but the demo
 *  works with all of them generically. EvolutionSession erases types internally. */
export function createDemoAlgorithmConfig(
  selectedMethod: Methods,
  outputCount?: number
): ErasedSessionConfig {
  switch (selectedMethod) {
    case Methods.NEAT:
      return { algorithm: { name: 'NEAT' } }
    case Methods.CPPN:
      return {
        algorithm: {
          name: 'CPPN',
          ...(outputCount == null
            ? {}
            : {
                genomeOptions: {
                  ...defaultCPPNGenomeOptions,
                  hiddenActivations: [
                    ...defaultCPPNNodeOptions.hiddenActivations,
                  ],
                  outputActivations: [Activation.Linear],
                  standaloneOutputActivation: [
                    [outputCount, Activation.Softmax],
                  ] as const,
                },
              }),
        },
      }
    case Methods.HyperNEAT:
      return {
        algorithm: { name: 'HyperNEAT' },
      }
    case Methods.ES_HyperNEAT:
      return {
        algorithm: { name: 'ES-HyperNEAT' },
      }
    case Methods.DES_HyperNEAT:
      return {
        algorithm: {
          name: 'DES-HyperNEAT',
          configData: {
            neat: defaultTopologyConfigOptions,
            cppn: defaultNEATConfigOptions,
          } as never,
          genomeOptions: defaultDESHyperNEATGenomeOptions,
        },
      }
  }
}

type DemoAlgorithmOverrides = Partial<
  Omit<EvolutionSessionOptions['algorithm'], 'name'>
>

export interface DemoOptions {
  method?: Methods
  datasetOptions?: Partial<DatasetOptions>
  algorithm?: DemoAlgorithmOverrides
  population?: EvolutionSessionOptions['population']
  evolution?: EvolutionSessionOptions['evolution']
  evaluation?: EvolutionSessionOptions['evaluation']
  learner?: EvolutionSessionOptions['learner']
  rng?: RNG
  signal?: AbortSignal
}

export const demo = async (
  options: DemoOptions = {}
): Promise<Organism<AlgorithmContext> | undefined> => {
  if (options == null || typeof options !== 'object') {
    throw new TypeError('demo() expects a DemoOptions object')
  }

  const {
    method: selectedMethod = method,
    datasetOptions: datasetOverrides,
    algorithm: algorithmOverrides,
    population,
    evolution,
    evaluation,
    learner,
    rng,
    signal,
  } = options

  const datasetOptions: DatasetOptions = {
    ...defaultDatasetOptions,
    dataset: new URL(
      // FIXME: make dataset pathname an env variable
      '../../generated/iris',
      import.meta.url
    ).pathname,
    validationFraction: 0.1,
    testFraction: 0.1,
    ...datasetOverrides,
  }

  const dataset = await loadDataset(datasetOptions)
  const environment = new DatasetEnvironment(dataset)

  const session = new EvolutionSession({
    algorithm: {
      ...createDemoAlgorithmConfig(selectedMethod, dataset.dimensions.outputs)
        .algorithm,
      ...(algorithmOverrides ?? {}),
    },
    task: createModuleEvaluationTaskConfig({
      descriptor: environment,
      moduleSpecifier: '@neat-evolution/dataset-environment',
    }),
    evolution: {
      iterations: 20,
      secondsLimit: 5,
      ...(evolution ?? {}),
    },
    ...(population != null ? { population } : {}),
    ...(evaluation != null ? { evaluation } : {}),
    ...(learner != null ? { learner } : {}),
    ...(rng != null ? { rng } : {}),
    ...(signal != null ? { signal } : {}),
  })

  try {
    return await session.evolve()
  } finally {
    await session.terminate()
  }
}
