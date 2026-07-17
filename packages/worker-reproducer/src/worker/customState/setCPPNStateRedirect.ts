import type { LinkKey } from '@neat-evolution/core'

import {
  type EmptyPayload,
  requestSetCPPNStateRedirect,
} from '../../actions.js'
import type { ReproducerHandlerContext } from '../ThreadContext.js'

export const setCPPNStateRedirect = (
  key: LinkKey,
  oldKey: LinkKey,
  context: ReproducerHandlerContext
): void => {
  const operation = context
    .call<EmptyPayload>(
      requestSetCPPNStateRedirect({
        key,
        oldKey,
      })
    )
    .then(() => undefined)
  context.pendingStateOperations.push(operation)
}
