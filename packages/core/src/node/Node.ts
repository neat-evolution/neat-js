import type { RNG } from '@neat-evolution/utils'
import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type {
  ConfigNodeOptionsOf,
  NodeFactoryOptionsOf,
  NodeTypeOf,
  StateNodeDataOf,
  StateNodeOf,
} from '../contexts/helpers.ts'
import type { NodeData } from './NodeData.ts'
import type { NodeFactory } from './NodeFactory.ts'
import type { NodeRef } from './NodeRef.ts'

export interface Node<Ctx extends AlgorithmContext> extends NodeRef {
  bias: number

  // NodeExtension
  config: ConfigNodeOptionsOf<Ctx>
  state: StateNodeOf<Ctx>

  // NodeFactory
  createNode: NodeFactory<Ctx>

  crossover: (
    other: NodeTypeOf<Ctx>,
    fitness: number,
    otherFitness: number,
    rng: RNG
  ) => NodeTypeOf<Ctx>
  clone: () => NodeTypeOf<Ctx>
  distance: (other: NodeTypeOf<Ctx>) => number
  toJSON: () => NodeData<
    NodeFactoryOptionsOf<Ctx>,
    ConfigNodeOptionsOf<Ctx>,
    StateNodeDataOf<Ctx>
  >
  toFactoryOptions: () => NodeFactoryOptionsOf<Ctx>
}
