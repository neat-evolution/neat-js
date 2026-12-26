import type { ConfigFactory } from '@neat-evolution/core'
import { createConfig as createNEATConfig } from '@neat-evolution/neat'

import type { HyperNEATContext } from './HyperNEATContext.ts'

/**
 * A network that paints the weights of another one has only a few inputs. It needs hidden nodes
 * before it paints a useful pattern, so it starts with some mutations.
 */
export const INITIAL_MUTATIONS = 100

export const createConfig: ConfigFactory<HyperNEATContext> = (factoryOptions) =>
  createNEATConfig({
    neat: { initialMutations: INITIAL_MUTATIONS, ...factoryOptions?.neat },
  })
