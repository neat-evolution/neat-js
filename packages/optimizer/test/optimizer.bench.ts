import type { OwnedGradient } from '@neat-evolution/core'
import { bench, describe } from 'vitest'
import { createOptimizer, type OwnedGradientTarget } from '../src/index.js'

const DIRECT_PARAMETER_COUNT = 256
const INDIRECT_PARAMETER_COUNT = 2_048

function createDirectGradients(): OwnedGradient[] {
  return Array.from({ length: DIRECT_PARAMETER_COUNT }, (_, index) => ({
    ownerId: { kind: 'direct-genome' },
    parameterId: {
      kind: 'link-weight',
      fromNodeKey: index,
      toNodeKey: index + 1,
    },
    value: index % 2 === 0 ? 0.25 : -0.25,
  }))
}

function createIndirectGradients(): OwnedGradient[] {
  return Array.from({ length: INDIRECT_PARAMETER_COUNT }, (_, index) => ({
    ownerId: {
      kind: 'des-topology-link',
      fromNodeKey: index,
      toNodeKey: index + 1,
    },
    parameterId: { kind: 'owner-scalar', name: 'weight' },
    value: index % 2 === 0 ? 0.25 : -0.25,
  }))
}

function createTarget(gradients: OwnedGradient[]): OwnedGradientTarget {
  return {
    getOwnedParameters: () => gradients,
    getOwnedGradients: () => gradients,
    applyOwnedGradients: () => {},
    zeroGradients: () => {},
  }
}

function benchmarkOwnedParameters(
  label: string,
  gradients: OwnedGradient[]
): void {
  const target = createTarget(gradients)
  const sgd = createOptimizer({ kind: 'sgd', learningRate: 0.001 })
  const adam = createOptimizer({ kind: 'adam', learningRate: 0.001 })
  const adamw = createOptimizer({ kind: 'adamw', learningRate: 0.001 })
  const rmsprop = createOptimizer({ kind: 'rmsprop', learningRate: 0.001 })
  sgd.update(target)
  adam.update(target)
  adamw.update(target)
  rmsprop.update(target)

  describe(`${label} (${gradients.length} caller-owned parameters)`, () => {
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
}

benchmarkOwnedParameters('direct-genome ownership', createDirectGradients())
benchmarkOwnedParameters(
  'DES nested topology ownership',
  createIndirectGradients()
)
