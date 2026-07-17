import type { Dispatcher } from './Dispatcher.js'
import type { MessageCreator, WorkerMessage } from './types.js'

const identityPayloadCreator = <P>(payload: P) => payload

export function createMessage<
  P = unknown,
  R = unknown,
  Args extends unknown[] = [payload: P],
>(
  type: string,
  payloadCreator: (...args: Args) => P = identityPayloadCreator as unknown as (
    ...args: Args
  ) => P,
  metaCreator?: (...args: Args) => WorkerMessage<P, R>['meta']
) {
  const creator: MessageCreator<P, R, Args> = (
    ...args: Args
  ): WorkerMessage<P, R> => {
    const message: WorkerMessage<P, R> = {
      type,
      payload: payloadCreator(...args),
    }
    const meta = metaCreator?.(...args)
    if (meta != null) message.meta = meta
    return message
  }
  creator.toString = () => type
  return creator
}

/** @deprecated Use createMessage. */
export const createAction = createMessage

type PayloadCreator<Args extends unknown[] = unknown[], Result = unknown> = (
  ...args: Args
) => Result

// biome-ignore lint/suspicious/noExplicitAny: message maps intentionally accept heterogeneous creator signatures.
type AnyPayloadCreator = (...args: any[]) => unknown

interface MessageMap {
  [key: string]: AnyPayloadCreator | MessageMap
}

export function createMessages(
  messageMap: MessageMap,
  prefix = ''
): Record<string, unknown> {
  const messages: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(messageMap)) {
    const type = prefix.length > 0 ? `${prefix}/${key}` : key
    messages[key] =
      typeof value === 'function'
        ? createMessage(type, value)
        : createMessages(value, type)
  }
  return messages
}

/** @deprecated Use createMessages. */
export const createActions = createMessages

export function bindMessageCreators(
  messageCreators: Record<string, AnyPayloadCreator>,
  dispatcher: Dispatcher
): Record<string, PayloadCreator> {
  const bound: Record<string, PayloadCreator> = {}
  for (const [key, creator] of Object.entries(messageCreators)) {
    bound[key] = async (...args: unknown[]) => {
      const message = creator(...args)
      if (!isWorkerMessage(message)) {
        throw new Error('Message creator must return a WorkerMessage')
      }
      return await dispatcher.call(message)
    }
  }
  return bound
}

/** @deprecated Use bindMessageCreators. */
export const bindActionCreators = bindMessageCreators

export function isWorkerMessage(value: unknown): value is WorkerMessage {
  return (
    value != null &&
    typeof value === 'object' &&
    'type' in value &&
    typeof value.type === 'string'
  )
}

/** @deprecated Use isWorkerMessage. */
export const isFSA = isWorkerMessage
/** @deprecated Use isWorkerMessage. */
export const isWorkerAction = isWorkerMessage
