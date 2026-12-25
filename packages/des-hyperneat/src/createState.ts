import type { StateFactory } from '@neat-evolution/core'

import type { DESHyperNEATContext } from './DESHyperNEATContext.ts'
import { DESHyperNEATState } from './DESHyperNEATState.ts'
import type { DESHyperNEATStateData } from './DESHyperNEATStateData.ts'

export const createState: StateFactory<DESHyperNEATContext> = (
  stateFactoryOptions?: DESHyperNEATStateData
) => {
  return new DESHyperNEATState(stateFactoryOptions)
}
