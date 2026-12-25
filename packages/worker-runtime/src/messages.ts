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

export function isWorkerMessage(value: unknown): value is WorkerMessage {
  return (
    value != null &&
    typeof value === 'object' &&
    'type' in value &&
    typeof value.type === 'string'
  )
}
