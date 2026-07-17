import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'
import { Methods } from '../src/demo.js'
import {
  createIrisBackpropLearner,
  irisBackpropDemo,
} from '../src/features/iris-backprop/irisBackpropDemo.js'

describe.sequential('Iris backprop integration demo', () => {
  test.each(
    Object.values(Methods)
  )('%s completes a Lamarckian evaluation transaction', async (method) => {
    const best = await irisBackpropDemo({
      method,
      inheritance: 'lamarckian',
      optimizer: {
        kind: 'adam',
        learningRate: 0.001,
        epsilon: 1e-8,
      },
      epochs: 1,
      datasetOptions: {
        dataset: new URL('../generated/iris', import.meta.url).pathname,
      },
      population: { options: { populationSize: 2 } },
      evolution: {
        initialMutations: 0,
        iterations: 1,
        secondsLimit: 0,
        quiet: true,
      },
      evaluation: {
        backend: { kind: 'workers', threadCount: 1, taskCount: 2 },
      },
      rng: createRNG(`iris-backprop-integration:${method}`),
    })

    expect(best).toBeDefined()
    expect(best?.fitness).toBeTypeOf('number')
    expect(Number.isFinite(best?.fitness)).toBe(true)
  }, 30_000)

  test('Baldwinian learner disables writeback without disabling training', () => {
    expect(
      createIrisBackpropLearner({
        inheritance: 'baldwinian',
        optimizer: { kind: 'adam', learningRate: 0.01 },
        epochs: 2,
      })
    ).toEqual({
      kind: 'module',
      moduleSpecifier: '@neat-evolution/evaluation-runtime/backprop',
      inheritance: 'baldwinian',
      options: {
        optimizer: { kind: 'adam', learningRate: 0.01 },
        epochs: 2,
      },
    })
  })
})
