import { Activation, type GenomeOptions } from '@neat-evolution/core'
import { defaultCPPNNodeOptions } from '@neat-evolution/cppn'
import {
  DatasetEnvironment,
  type DatasetOptions,
  defaultDatasetOptions,
  loadDataset,
} from '@neat-evolution/dataset-environment'
import {
  type Champion,
  EvolutionSession,
  type EvolutionSessionOptions,
  type EvolveLimits,
} from '@neat-evolution/evolution-session'
import {
  type AlgorithmName,
  algorithms,
} from '@neat-evolution/evolution-session/algorithms'

import { createDatasetWorker } from './workers.js'

/** Only a plain CPPN needs settings here: it does not know that the outputs are classes. */
export function createDemoGenomeOptions(
  method: AlgorithmName,
  outputCount: number
): GenomeOptions {
  if (method !== 'CPPN') return {}
  return {
    hiddenActivations: [...defaultCPPNNodeOptions.hiddenActivations],
    outputActivations: [Activation.Linear],
    standaloneOutputActivation: [[outputCount, Activation.Softmax]],
  }
}

export interface DemoOptions {
  /** DES-HyperNEAT by default. */
  method?: AlgorithmName
  dataset?: Partial<DatasetOptions>
  session?: Partial<EvolutionSessionOptions>
  /** 20 generations or 5 seconds by default. */
  limits?: EvolveLimits
}

/** Runs one algorithm on Iris and returns the best network. */
export async function demo(
  options: DemoOptions = {}
): Promise<Champion | undefined> {
  const { method = 'DES-HyperNEAT' } = options
  const dataset = await loadDataset({
    ...defaultDatasetOptions,
    dataset: new URL('../../generated/iris', import.meta.url).pathname,
    validationFraction: 0.1,
    testFraction: 0.1,
    ...options.dataset,
  })
  const session = new EvolutionSession({
    algorithm: algorithms[method],
    environment: new DatasetEnvironment(dataset),
    createWorker: createDatasetWorker,
    genomeOptions: createDemoGenomeOptions(method, dataset.dimensions.outputs),
    ...options.session,
  })
  await session.evolve({ generations: 20, secondsLimit: 5, ...options.limits })
  return session.checkpoint?.best
}
