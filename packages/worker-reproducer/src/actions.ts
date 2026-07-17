import type {
  ConfigData,
  GenomeFactoryOptions,
  GenomeOptions,
  InitConfig,
  LinkKey,
} from '@neat-evolution/core'
import type {
  OrganismFactoryOptions,
  PopulationOptions,
} from '@neat-evolution/evolution'
import { createMessage } from '@neat-evolution/worker-runtime'

import type { WorkerReproducerThreadOptions } from './WorkerReproducerOptions.js'

export enum ActionType {
  INIT_REPRODUCER = 'INIT_REPRODUCER',
  TERMINATE = 'TERMINATE',

  REQUEST_REPRODUCE_BATCH = 'REQUEST_REPRODUCE_BATCH',

  // custom state
  REQUEST_SET_CPPN_STATE_REDIRECT = 'REQUEST_SET_CPPN_STATE_REDIRECT',
}

export interface InitReproducerPayload<
  CD extends ConfigData = ConfigData,
  GO extends GenomeOptions = GenomeOptions,
> {
  workerIndex: number
  reproducerOptions: WorkerReproducerThreadOptions
  populationOptions: PopulationOptions
  configData: CD
  genomeOptions: GO
  initConfig: InitConfig
  algorithmModuleSpecifier: string
}

/** enables custom state */
export enum StateType {
  /** state.neat() */
  NEAT,
  /** state.custom.singeCPPNState */
  SINGLE_CPPN_STATE,
  /** state.custom.uniqueCPPNStates.get(key) */
  UNIQUE_CPPN_STATES,
}

export type EmptyPayload = Record<string, never>

export interface OrganismPayload<
  GFO extends GenomeFactoryOptions = GenomeFactoryOptions,
> {
  genome: GFO
  organismState: OrganismFactoryOptions
}

export interface OrganismBatchPayload<
  GFO extends GenomeFactoryOptions = GenomeFactoryOptions,
> {
  organisms: Array<OrganismPayload<GFO>>
}

export interface MutationOrganismPayload<
  GFO extends GenomeFactoryOptions = GenomeFactoryOptions,
> extends OrganismPayload<GFO> {
  mutationSeed: string
}

export interface ReproduceBatchPayload<
  GFO extends GenomeFactoryOptions = GenomeFactoryOptions,
> {
  organisms: Array<MutationOrganismPayload<GFO>>
}

export interface CPPNStateRedirectPayload {
  key: LinkKey
  oldKey: LinkKey
}

// Action creators for worker-reproducer
export const initReproducer = createMessage<InitReproducerPayload, null>(
  ActionType.INIT_REPRODUCER
)

export const terminate = createMessage<null, null>(
  ActionType.TERMINATE,
  () => null
)

export const requestReproduceBatch = createMessage<
  ReproduceBatchPayload,
  OrganismBatchPayload
>(ActionType.REQUEST_REPRODUCE_BATCH)

export const requestSetCPPNStateRedirect = createMessage<
  CPPNStateRedirectPayload,
  EmptyPayload
>(ActionType.REQUEST_SET_CPPN_STATE_REDIRECT)
