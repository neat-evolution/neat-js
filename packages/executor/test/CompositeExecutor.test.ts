import {
  Activation,
  directGenomeParameterOwnership,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'

import {
  type CompositeExecutor,
  createCompositeExecutor,
} from '../src/CompositeExecutor.js'
import { isTrainableExecutor } from '../src/Executor.js'

function createPhenotype(weight: number): Phenotype {
  return {
    length: 2,
    inputs: [0],
    outputs: [1],
    actions: [
      [PhenotypeActionType.Link, 0, 1, weight],
      [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
    ],
    parameterOwnership: directGenomeParameterOwnership('test', 0, [
      { kind: 'link-weight', fromNodeKey: 0, toNodeKey: 1 },
      { kind: 'node-bias', nodeKey: 1 },
    ]),
  }
}

function createHarness(): CompositeExecutor {
  const actor = createPhenotype(2)
  const critic = createPhenotype(3)
  return createCompositeExecutor({
    ...actor,
    composite: {
      version: 1,
      algorithmId: 'test-composite',
      revision: 0,
      schemaSignature: 'composite-genome/v1:actor:neat|critic:es-hyperneat',
      components: [
        {
          key: 'actor',
          algorithmId: 'neat',
          phenotype: actor,
        },
        {
          key: 'critic',
          algorithmId: 'es-hyperneat',
          phenotype: critic,
        },
      ],
    },
  })
}

describe('CompositeExecutor', () => {
  test('uses component zero as the backward-compatible primary executor', () => {
    const executor = createHarness()

    expect(executor.forward([4])).toEqual(new Float64Array([8]))
    expect(executor.component('critic').forward([4])).toEqual(
      new Float64Array([12])
    )
  })

  test('exposes a separate trainable executor for every configured genome', () => {
    const executor = createHarness()

    expect(isTrainableExecutor(executor.trainableComponent('actor'))).toBe(true)
    expect(isTrainableExecutor(executor.trainableComponent('critic'))).toBe(
      true
    )
    expect(executor.executors).toHaveLength(2)
  })
})
