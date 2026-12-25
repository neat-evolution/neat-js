import { Handler, type WorkerContext } from '@neat-evolution/worker-runtime'

import {
  ActionType,
  type InitReproducerPayload,
  type ReproduceBatchPayload,
} from './actions.js'
import { initThread } from './worker/initThread.js'
import { reproduceBatch } from './worker/reproduceBatch.js'
import type { ThreadContext } from './worker/ThreadContext.js'

const handler = new Handler()

const threadContext: ThreadContext & Partial<WorkerContext> = {
  threadInfo: null,
  pendingStateOperations: [],
}

function getThreadContext(): ThreadContext & WorkerContext {
  return threadContext as ThreadContext & WorkerContext
}

handler.register(ActionType.INIT_REPRODUCER, async (payload, context) => {
  // Copy WorkerContext properties once during init (like worker-evaluator)
  Object.assign(threadContext, context)
  await initThread(payload as InitReproducerPayload, getThreadContext())
})

handler.register(ActionType.REQUEST_REPRODUCE_BATCH, async (payload) => {
  return await reproduceBatch(
    payload as ReproduceBatchPayload,
    getThreadContext()
  )
})

handler.register(ActionType.TERMINATE, () => null)

handler.ready()
