import type { GenomeData } from '@neat-evolution/core'

import type { DESHyperNEATConfigData } from './DESHyperNEATConfigData.ts'
import type {
  DESHyperNEATGenomeFactoryOptions,
  DESHyperNEATLinkData,
  DESHyperNEATNodeData,
} from './DESHyperNEATGenomeFactoryOptions.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import type { DESHyperNEATStateData } from './DESHyperNEATStateData.ts'

export type DESHyperNEATGenomeData = GenomeData<
  DESHyperNEATConfigData,
  DESHyperNEATStateData,
  DESHyperNEATNodeData,
  DESHyperNEATLinkData,
  DESHyperNEATGenomeFactoryOptions,
  DESHyperNEATGenomeOptions
>
