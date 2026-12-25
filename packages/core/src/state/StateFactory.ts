import type { AlgorithmContext } from '../contexts/AlgorithmContext.ts'
import type { StateDataOf, StateTypeOf } from '../contexts/helpers.ts'

export type StateFactory<Ctx extends AlgorithmContext> = (
  factoryOptions?: StateDataOf<Ctx>
) => StateTypeOf<Ctx>
