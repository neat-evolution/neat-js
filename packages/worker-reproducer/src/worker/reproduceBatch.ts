import { createRNG } from '@neat-evolution/utils'

import type { OrganismBatchPayload, ReproduceBatchPayload } from '../actions.js'
import { hydrateOrganismPayload } from './hydrateOrganismPayload.js'
import type { ReproducerHandlerContext } from './ThreadContext.js'

export const reproduceBatch = async (
  payload: ReproduceBatchPayload,
  context: ReproducerHandlerContext
): Promise<OrganismBatchPayload> => {
  if (context.threadInfo == null) {
    throw new Error('reproduceBatch threadInfo not initialized')
  }

  const organisms: OrganismBatchPayload['organisms'] = []
  for (const mutation of payload.organisms) {
    const child = hydrateOrganismPayload(mutation, context)
    try {
      if (context.threadInfo.populationOptions.mutateOffspring) {
        await child.mutate(createRNG(mutation.mutationSeed))
      }
    } finally {
      await Promise.all(context.pendingStateOperations.splice(0))
    }
    organisms.push({
      genome: child.genome.toFactoryOptions(),
      organismState: child.toFactoryOptions(),
    })
  }
  return { organisms }
}
