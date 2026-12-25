import type { ConfigData, GenomeData, StateData } from '@neat-evolution/core'

import type {
  NEATGenomeFactoryOptions,
  NEATHiddenNodeData,
  NEATLinkData,
} from './NEATGenomeFactoryOptions.ts'
import type { NEATGenomeOptions } from './NEATGenomeOptions.ts'

export type NEATGenomeData = GenomeData<
  ConfigData,
  StateData,
  NEATHiddenNodeData,
  NEATLinkData,
  NEATGenomeFactoryOptions,
  NEATGenomeOptions
>
