import { describe, expect, it } from 'vite-plus/test'

import { deserializeError, serializeError } from '../src/errors.js'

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
