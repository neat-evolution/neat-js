import type { StateFactory } from '@neat-evolution/core'

import type { NEATContext } from './NEATContext.ts'
import { NEATState } from './NEATState.ts'

export const createState: StateFactory<NEATContext> = () => {
  return new NEATState()
}
