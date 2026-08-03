import type { AlgorithmContext } from '@neat-evolution/core'

import type { CompositeGenome } from './CompositeGenome.js'
import type {
  CompositeConfigData,
  CompositeGenomeData,
  CompositeGenomeFactoryOptions,
  CompositeGenomeOptions,
  CompositeStateData,
} from './CompositeGenomeTypes.js'
import type {
  CompositeConfigProvider,
  CompositeStateProvider,
} from './CompositeProviders.js'

/** Type context for a composite organism. Its graph-compatible surface is primary. */
export interface CompositeContext extends AlgorithmContext {
  Config: {
    FactoryOptions: CompositeConfigData
    NodeOptions: unknown
    LinkOptions: unknown
    Data: CompositeConfigData
    Type: CompositeConfigProvider
  }
  State: {
    Data: CompositeStateData
    NodeData: unknown
    LinkData: unknown
    Node: unknown
    Link: unknown
    Type: CompositeStateProvider
  }
  Node: {
    HiddenData: unknown
    FactoryOptions: unknown
    Type: unknown
  }
  Link: {
    Data: unknown
    FactoryOptions: unknown
    Type: unknown
  }
  Genome: {
    FactoryOptions: CompositeGenomeFactoryOptions
    Options: CompositeGenomeOptions
    Data: CompositeGenomeData
    Type: CompositeGenome
  }
}
