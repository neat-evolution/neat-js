import type { ConfigData, GenomeData, StateData } from '@neat-evolution/core'
import type { NEATLinkData } from '@neat-evolution/neat'

import type {
  CPPNGenomeFactoryOptions,
  CPPNNodeData,
} from './CPPNGenomeFactoryOptions.ts'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.ts'

export type CPPNGenomeData<GO extends CPPNGenomeOptions> = GenomeData<
  ConfigData,
  StateData,
  CPPNNodeData,
  NEATLinkData,
  CPPNGenomeFactoryOptions,
  GO
>
