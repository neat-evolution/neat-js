import type { GenomeFactoryOptions, LinkKey } from '@neat-evolution/core'
import type { OrganismFactoryOptions } from '@neat-evolution/evolution'
import { createMessage } from '@neat-evolution/worker-runtime'

export interface OrganismPayload {
  genome: GenomeFactoryOptions
  organismState: OrganismFactoryOptions
}

export interface OffspringPayload extends OrganismPayload {
  /** Left out when offspring are not mutated. */
  mutationSeed?: string
}

export interface CPPNStateRedirectPayload {
  key: LinkKey
  oldKey: LinkKey
}

export const requestMutate = createMessage<
  OffspringPayload[],
  OrganismPayload[]
>('REQUEST_MUTATE')

export const requestSetCPPNStateRedirect = createMessage<
  CPPNStateRedirectPayload,
  null
>('REQUEST_SET_CPPN_STATE_REDIRECT')
