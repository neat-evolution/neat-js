import { describe, test } from 'vite-plus/test'
import { demo } from '../src/demo.js'

describe('demo benchmark', () => {
  test('DES-HyperNEAT demo', async ({ bench }) => {
    await bench('DES-HyperNEAT demo', async () => {
      await demo({
        datasetOptions: {
          dataset: new URL('../generated/iris', import.meta.url).pathname,
        },
        evolution: {
          iterations: 1,
          secondsLimit: 2,
        },
      })
    }).run({
      iterations: 1,
    })
  })
})
