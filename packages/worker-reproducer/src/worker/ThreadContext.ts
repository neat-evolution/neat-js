import type {
  ConfigFactory,
  ConfigProvider,
  GenomeFactory,
  GenomeOptions,
  InitConfig,
} from '@neat-evolution/core'
import type { PopulationOptions } from '@neat-evolution/evolution'
import type { WorkerContext } from '@neat-evolution/worker-actions'
import type { WorkerReproducerThreadOptions } from '../WorkerReproducerOptions.js'
import type { WorkerState } from '../WorkerState.js'

export interface PartialAlgorithm {
  createConfig: ConfigFactory
  createGenome: GenomeFactory
}

export interface ThreadInfo<GO extends GenomeOptions = GenomeOptions> {
  reproducerOptions?: WorkerReproducerThreadOptions
  populationOptions: PopulationOptions
  stateProvider: WorkerState
  configProvider: ConfigProvider
  genomeOptions: GO
  initConfig: InitConfig
  algorithm: PartialAlgorithm
}

export interface ThreadContext {
  threadInfo: ThreadInfo | null
  pendingStateOperations: Promise<void>[]
}

export type ReproducerHandlerContext = ThreadContext & WorkerContext
