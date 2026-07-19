import { serialize } from 'node:v8'
import { createOptimizer } from '@neat-evolution/optimizer'

const fixtures = [
  {
    name: 'direct',
    values: Array.from({ length: 256 }, (_, index) => ({
      ownerId: { kind: 'direct-genome' },
      parameterId: {
        kind: 'link-weight',
        fromNodeKey: index,
        toNodeKey: index + 1,
      },
      value: index % 2 === 0 ? 0.25 : -0.25,
    })),
  },
  {
    name: 'indirect',
    values: Array.from({ length: 2_048 }, (_, index) => ({
      ownerId: {
        kind: 'des-topology-link',
        fromNodeKey: index,
        toNodeKey: index + 1,
      },
      parameterId: { kind: 'owner-scalar', name: 'weight' },
      value: index % 2 === 0 ? 0.25 : -0.25,
    })),
  },
]

const optimizerKinds = ['sgd', 'adam', 'adamw', 'rmsprop']

console.log('fixture\tparameters\toptimizer\tserializedStateBytes')
for (const fixture of fixtures) {
  const target = {
    getOwnedParameters: () => fixture.values,
    getOwnedGradients: () => fixture.values,
    applyOwnedGradients: () => {},
    zeroGradients: () => {},
  }
  for (const kind of optimizerKinds) {
    const optimizer = createOptimizer({ kind, learningRate: 0.001 })
    optimizer.update(target)
    console.log(
      `${fixture.name}\t${fixture.values.length}\t${kind}\t${serialize(optimizer.toJSON()).byteLength}`
    )
  }
}
