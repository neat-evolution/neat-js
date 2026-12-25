import type { MessageCreator, WorkerMessage } from './types.ts'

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

/** The same message, for one dispatcher. */
export function toChannel(
  message: WorkerMessage,
  channel: string
): WorkerMessage {
  return { ...message, meta: { ...message.meta, channel } }
}

/** What `toChannel` got. */
export function withoutChannel(message: WorkerMessage): WorkerMessage {
  const { channel: _, ...meta } = message.meta ?? {}
  return { ...message, meta }
}

export function isWorkerMessage(value: unknown): value is WorkerMessage {
  return (
    value != null &&
    typeof value === 'object' &&
    'type' in value &&
    typeof value.type === 'string'
  )
}
