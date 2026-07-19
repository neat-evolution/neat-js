import type { OwnedGradient } from '@neat-evolution/core'
import { bench, describe } from 'vitest'
import { createOptimizer, type OwnedGradientTarget } from '../src/index.js'

const PARAMETER_COUNT = 2_048
const gradients: OwnedGradient[] = Array.from(
  { length: PARAMETER_COUNT },
  (_, index) => ({
    ownerId: { kind: 'ephemeral-model', id: `parameter:${index}` },
    parameterId: { kind: 'owner-scalar', name: 'weight' },
    value: index % 2 === 0 ? 0.25 : -0.25,
  })
)

const target: OwnedGradientTarget = {
  getOwnedParameters: () => gradients,
  getOwnedGradients: () => gradients,
  applyOwnedGradients: () => {},
  zeroGradients: () => {},
}

const sgd = createOptimizer({ kind: 'sgd', learningRate: 0.001 })
const adam = createOptimizer({ kind: 'adam', learningRate: 0.001 })
const adamw = createOptimizer({ kind: 'adamw', learningRate: 0.001 })
const rmsprop = createOptimizer({ kind: 'rmsprop', learningRate: 0.001 })
sgd.update(target)
adam.update(target)
adamw.update(target)
rmsprop.update(target)

describe(`optimizer fixed work (${PARAMETER_COUNT} owned parameters)`, () => {
  bench(
    'SGD update',
    () => {
      sgd.update(target)
    },
    { iterations: 100 }
  )

  bench(
    'Adam update',
    () => {
      adam.update(target)
    },
    { iterations: 100 }
  )

  bench(
    'AdamW update',
    () => {
      adamw.update(target)
    },
    { iterations: 100 }
  )

  bench(
    'RMSprop update',
    () => {
      rmsprop.update(target)
    },
    { iterations: 100 }
  )

  bench(
    'Adam state serialization',
    () => {
      adam.toJSON()
    },
    { iterations: 100 }
  )
})
