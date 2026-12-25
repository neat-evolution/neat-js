import { describe, expect, test } from 'vite-plus/test'

import { demo } from '../src/demo.js'

describe('demo options', () => {
  test('rejects the removed positional factory API', async () => {
    await expect(demo((() => {}) as never)).rejects.toThrow(
      'demo() expects a DemoOptions object'
    )
  })
})
