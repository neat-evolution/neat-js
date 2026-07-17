export interface SerializedError {
  name: string
  message: string
  stack?: string
  cause?: unknown
  [key: string]: unknown
}

export class WorkerRuntimeError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    options?: ErrorOptions
  ) {
    super(message, options)
    this.name = 'WorkerRuntimeError'
  }
}

export class WorkerCallTimeoutError extends WorkerRuntimeError {
  constructor(timeout: number) {
    super(`Worker call timed out after ${timeout}ms`, 'WORKER_CALL_TIMEOUT')
    this.name = 'WorkerCallTimeoutError'
  }
}

export class WorkerCallAbortedError extends WorkerRuntimeError {
  constructor(reason?: unknown) {
    super('Worker call was aborted', 'WORKER_CALL_ABORTED', {
      cause: reason,
    })
    this.name = 'WorkerCallAbortedError'
  }
}

export class WorkerFailedError extends WorkerRuntimeError {
  constructor(message: string, cause?: unknown) {
    super(message, 'WORKER_FAILED', { cause })
    this.name = 'WorkerFailedError'
  }
}

export class WorkerClosedError extends WorkerRuntimeError {
  constructor(message = 'Worker runtime is closed') {
    super(message, 'WORKER_CLOSED')
    this.name = 'WorkerClosedError'
  }
}

export class WorkerQueueFullError extends WorkerRuntimeError {
  constructor(limit: number) {
    super(
      `Worker queue is full (maximum ${limit} waiting tasks)`,
      'WORKER_QUEUE_FULL'
    )
    this.name = 'WorkerQueueFullError'
  }
}

export class WorkerPostMessageError extends WorkerRuntimeError {
  constructor(cause: unknown) {
    super('Unable to post message to worker', 'WORKER_POST_MESSAGE', { cause })
    this.name = 'WorkerPostMessageError'
  }
}

export class WorkerProtocolError extends WorkerRuntimeError {
  constructor(message: string) {
    super(message, 'WORKER_PROTOCOL_ERROR')
    this.name = 'WorkerProtocolError'
  }
}

export function serializeError(error: unknown): SerializedError {
  if (!(error instanceof Error)) {
    return { name: 'Error', message: String(error) }
  }

  const serialized: SerializedError = {
    name: error.name,
    message: error.message,
  }
  if (error.stack != null) serialized.stack = error.stack
  if (error.cause !== undefined) {
    serialized.cause = serializeError(error.cause)
  }
  const record = error as unknown as Record<string, unknown>
  for (const key of Object.getOwnPropertyNames(error)) {
    if (!['name', 'message', 'stack', 'cause'].includes(key)) {
      serialized[key] = record[key]
    }
  }
  return serialized
}

export function deserializeError(serialized: unknown): Error {
  if (
    serialized == null ||
    typeof serialized !== 'object' ||
    !('message' in serialized)
  ) {
    return new Error(String(serialized))
  }

  const { name, message, stack, cause, ...rest } = serialized as SerializedError
  const error = new Error(message, {
    ...(cause !== undefined ? { cause: deserializeError(cause) } : {}),
  })
  error.name = name || 'Error'
  if (stack !== undefined) error.stack = stack
  Object.assign(error, rest)
  return error
}

export function errorFromEvent(event: unknown, fallback: string): Error {
  if (event instanceof Error) return event
  if (event != null && typeof event === 'object' && 'error' in event) {
    const nested = (event as { error: unknown }).error
    if (nested instanceof Error) return nested
    return new Error(String(nested))
  }
  return new Error(event == null ? fallback : String(event))
}
