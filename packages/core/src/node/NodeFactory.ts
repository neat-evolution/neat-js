import type { RNG } from '@neat-evolution/utils'

import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type {
  ConfigNodeOptionsOf,
  NodeFactoryOptionsOf,
  NodeTypeOf,
  StateNodeOf,
} from '../contexts/helpers.ts'

import type { NodeFactoryOptions } from './NodeFactoryOptions.ts'

export interface NodeFactory<Ctx extends AlgorithmContext> {
  (
    factoryOptions: NodeFactoryOptions,
    config: ConfigNodeOptionsOf<Ctx>,
    state: StateNodeOf<Ctx>,
    rng?: RNG
  ): NodeTypeOf<Ctx>
  (
    factoryOptions: NodeFactoryOptions & Partial<NodeFactoryOptionsOf<Ctx>>,
    config: ConfigNodeOptionsOf<Ctx>,
    state: StateNodeOf<Ctx>,
    rng?: RNG
  ): NodeTypeOf<Ctx>
}
