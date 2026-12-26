import type { ConfigFactory } from '@neat-evolution/core'
import { createConfig as createNEATConfig } from '@neat-evolution/neat'

import type { CPPNContext } from './CPPNContext.ts'

/** Only hidden nodes make a CPPN more than NEAT, so it adds them three times as often. */
export const ADD_NODE_PROBABILITY = 0.1

export const createConfig: ConfigFactory<CPPNContext> = (factoryOptions) =>
  createNEATConfig({
    neat: { addNodeProbability: ADD_NODE_PROBABILITY, ...factoryOptions?.neat },
  })
