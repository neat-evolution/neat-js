import { describe, test } from 'vite-plus/test'

describe('simple benchmark', () => {
  test('math', async ({ bench }) => {
    await bench('math', () => {
      Math.sqrt(100)
    }).run({ time: 50 })
  })
})
