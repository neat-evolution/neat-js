import type {
  AlgorithmContext,
  ConfigData,
  ConfigFactoryOptions,
  LinkFactoryOptions,
  StateData,
} from '@neat-evolution/core'
import type {
  NEATConfig,
  NEATLink,
  NEATLinkData,
  NEATState,
} from '@neat-evolution/neat'

import type { CPPNGenome } from './CPPNGenome.ts'
import type { CPPNGenomeData } from './CPPNGenomeData.ts'
import type {
  CPPNGenomeFactoryOptions,
  CPPNNodeData,
} from './CPPNGenomeFactoryOptions.ts'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.ts'
import type { CPPNNode } from './CPPNNode.ts'
import type { CPPNNodeFactoryOptions } from './CPPNNodeFactoryOptions.ts'

export interface CPPNContext<
  GO extends CPPNGenomeOptions = CPPNGenomeOptions,
> extends AlgorithmContext {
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
    HiddenData: CPPNNodeData
    FactoryOptions: CPPNNodeFactoryOptions
    Type: CPPNNode
  }
  Link: {
    Data: NEATLinkData
    FactoryOptions: LinkFactoryOptions
    Type: NEATLink
  }
  Genome: {
    FactoryOptions: CPPNGenomeFactoryOptions
    Options: GO
    Data: CPPNGenomeData<GO>
    Type: CPPNGenome<GO>
  }
}
