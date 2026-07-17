import { describe, expect, test } from 'vitest'

import { createAgent } from '../src/features/backprop/index.js'

describe('backprop learner entrypoint', () => {
  test('exports the session runtime field by its semantic name', () => {
    expect(createAgent).toBeTypeOf('function')
  })
})
