import { describe, expect, it } from 'vite-plus/test'

import {
  deserializeError,
  errorFromEvent,
  serializeError,
} from '../src/errors.js'

describe('worker error serialization', () => {
  it('preserves standard fields and nested causes', () => {
    const cause = new Error('inner error')
    const error = new TypeError('outer error', { cause })

    const serialized = serializeError(error)
    expect(serialized).toMatchObject({
      name: 'TypeError',
      message: 'outer error',
      cause: { name: 'Error', message: 'inner error' },
    })
    expect(serialized.stack).toBeDefined()

    const deserialized = deserializeError(serialized)
    expect(deserialized.name).toBe('TypeError')
    expect(deserialized.message).toBe('outer error')
    expect(deserialized.cause).toBeInstanceOf(Error)
    expect((deserialized.cause as Error).message).toBe('inner error')
  })

  it('preserves enumerable and non-enumerable custom fields', () => {
    const error = new Error('details') as Error & {
      code: string
      data: { value: number }
    }
    error.code = 'ERR_WORKER'
    Object.defineProperty(error, 'data', {
      value: { value: 42 },
      enumerable: false,
    })

    const deserialized = deserializeError(serializeError(error)) as Error & {
      code: string
      data: { value: number }
    }
    expect(deserialized.code).toBe('ERR_WORKER')
    expect(deserialized.data).toEqual({ value: 42 })
  })

  it('normalizes non-error values', () => {
    expect(deserializeError(serializeError('worker failed')).message).toBe(
      'worker failed'
    )
  })
})

describe('errorFromEvent', () => {
  it('keeps the error that the event carries', () => {
    const error = new Error('real')
    expect(errorFromEvent(error)).toBe(error)
    expect(errorFromEvent({ error, message: 'text' })).toBe(error)
  })

  it('uses the text and place when a browser hides the error', () => {
    expect(
      errorFromEvent({
        error: null,
        message: 'Uncaught Error: boom',
        filename: 'http://localhost/train.worker.js',
        lineno: 3,
        colno: 7,
      })?.message
    ).toBe('Uncaught Error: boom (http://localhost/train.worker.js:3:7)')
  })

  it('has nothing to say about an empty event', () => {
    expect(errorFromEvent(new Event('error'))).toBeUndefined()
    expect(errorFromEvent(undefined)).toBeUndefined()
  })
})
