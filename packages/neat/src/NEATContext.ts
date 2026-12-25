import type {
  AlgorithmContext,
  ConfigData,
  ConfigFactoryOptions,
  LinkFactoryOptions,
  NodeFactoryOptions,
  StateData,
} from '@neat-evolution/core'

import type { NEATConfig } from './NEATConfig.ts'
import type { NEATGenome } from './NEATGenome.ts'
import type { NEATGenomeData } from './NEATGenomeData.ts'
import type {
  NEATGenomeFactoryOptions,
  NEATHiddenNodeData,
  NEATLinkData,
} from './NEATGenomeFactoryOptions.ts'
import type { NEATGenomeOptions } from './NEATGenomeOptions.ts'
import type { NEATLink } from './NEATLink.ts'
import type { NEATNode } from './NEATNode.ts'
import type { NEATState } from './NEATState.ts'

export interface NEATContext extends AlgorithmContext {
  Config: {
    FactoryOptions: ConfigFactoryOptions
    NodeOptions: null
    LinkOptions: null
    Data: ConfigData
    Type: NEATConfig
  }
  State: {
    Data: StateData
    NodeData: null
    LinkData: null
    Node: null
    Link: null
    Type: NEATState
  }
  Node: {
    HiddenData: NEATHiddenNodeData
    FactoryOptions: NodeFactoryOptions
    Type: NEATNode
  }
  Link: {
    Data: NEATLinkData
    FactoryOptions: LinkFactoryOptions
    Type: NEATLink
  }
  Genome: {
    FactoryOptions: NEATGenomeFactoryOptions
    Options: NEATGenomeOptions
    Data: NEATGenomeData
    Type: NEATGenome
  }
}
