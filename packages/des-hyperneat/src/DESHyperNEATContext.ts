import type { AlgorithmContext, NEATConfigOptions } from '@neat-evolution/core'

import type { CustomState } from './CustomState.ts'
import type { CustomStateData } from './CustomStateData.ts'
import type { DESHyperNEATConfig } from './DESHyperNEATConfig.ts'
import type { DESHyperNEATConfigData } from './DESHyperNEATConfigData.ts'
import type { DESHyperNEATConfigFactoryOptions } from './DESHyperNEATConfigFactoryOptions.ts'
import type { DESHyperNEATGenome } from './DESHyperNEATGenome.ts'
import type { DESHyperNEATGenomeData } from './DESHyperNEATGenomeData.ts'
import type {
  DESHyperNEATGenomeFactoryOptions,
  DESHyperNEATLinkData,
  DESHyperNEATNodeData,
} from './DESHyperNEATGenomeFactoryOptions.ts'
import type { DESHyperNEATGenomeOptions } from './DESHyperNEATGenomeOptions.ts'
import type { DESHyperNEATLink } from './DESHyperNEATLink.ts'
import type { DESHyperNEATLinkFactoryOptions } from './DESHyperNEATLinkFactoryOptions.ts'
import type { DESHyperNEATNode } from './DESHyperNEATNode.ts'
import type { DESHyperNEATNodeFactoryOptions } from './DESHyperNEATNodeFactoryOptions.ts'
import type { DESHyperNEATState } from './DESHyperNEATState.ts'
import type { DESHyperNEATStateData } from './DESHyperNEATStateData.ts'

export interface DESHyperNEATContext extends AlgorithmContext {
  Config: {
    FactoryOptions: DESHyperNEATConfigFactoryOptions
    NodeOptions: NEATConfigOptions
    LinkOptions: NEATConfigOptions
    Data: DESHyperNEATConfigData
    Type: DESHyperNEATConfig
  }
  State: {
    Data: DESHyperNEATStateData
    NodeData: CustomStateData
    LinkData: CustomStateData
    Node: CustomState
    Link: CustomState
    Type: DESHyperNEATState
  }
  Node: {
    HiddenData: DESHyperNEATNodeData
    FactoryOptions: DESHyperNEATNodeFactoryOptions
    Type: DESHyperNEATNode
  }
  Link: {
    Data: DESHyperNEATLinkData
    FactoryOptions: DESHyperNEATLinkFactoryOptions
    Type: DESHyperNEATLink
  }
  Genome: {
    FactoryOptions: DESHyperNEATGenomeFactoryOptions
    Options: DESHyperNEATGenomeOptions
    Data: DESHyperNEATGenomeData
    Type: DESHyperNEATGenome
  }
}
