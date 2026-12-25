import { describe, test } from 'vite-plus/test'
import { demo } from '../src/demo.ts'

describe('demo benchmark', () => {
  test('DES-HyperNEAT demo', async ({ bench }) => {
    await bench('DES-HyperNEAT demo', async () => {
      await demo({
        dataset: {
          dataset: new URL('../generated/iris', import.meta.url).pathname,
        },
        limits: { generations: 2, secondsLimit: 2 },
      })
    }).run({
      iterations: 1,
    })
  })
})
