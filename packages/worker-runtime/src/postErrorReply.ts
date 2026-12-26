import { serializeError } from './errors.ts'
import type { WorkerMessage } from './types.ts'

/**
 * Answer a call with an error. An error can carry something that cannot be copied to another
 * thread, such as a function. The caller waits for an answer, so then only the text is sent.
 */
export function postErrorReply(
  post: (message: WorkerMessage) => void,
  meta: WorkerMessage['meta'],
  error: unknown
): void {
  const reply = (payload: unknown): void =>
    post({
      type: 'RESPONSE_ERROR',
      payload,
      error: true,
      meta: { ...meta, isResponse: true },
    })
  const payload = serializeError(error)
  try {
    reply(payload)
  } catch {
    const { name, message, stack } = payload
    reply({ name, message, ...(stack != null ? { stack } : {}) })
  }
}
