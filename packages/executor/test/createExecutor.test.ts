import {
  Activation,
  type OutputActivationGroup,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import { createExecutor } from '../src/index.ts'

import { phenotype } from './fixtures/phenotype.ts'

const createGroupedSoftmaxPhenotype = (): Phenotype & {
  outputActivationGroups: readonly OutputActivationGroup[]
} => ({
  length: 9,
  inputs: [0],
  outputs: [1, 2, 3, 4, 5, 6, 7, 8],
  actions: [
    [PhenotypeActionType.Activation, 1, 1001, Activation.Softmax],
    [PhenotypeActionType.Activation, 2, 1000, Activation.Softmax],
    [PhenotypeActionType.Activation, 3, -999, Activation.Softmax],
    [PhenotypeActionType.Activation, 4, -1000, Activation.Softmax],
    [PhenotypeActionType.Activation, 5, 1002, Activation.Softmax],
    [PhenotypeActionType.Activation, 6, 1001, Activation.Softmax],
    [PhenotypeActionType.Activation, 7, 1000, Activation.Softmax],
    [PhenotypeActionType.Activation, 8, 5, Activation.Linear],
  ],
  outputActivationGroups: [
    [2, Activation.Softmax],
    [2, Activation.Softmax],
    [3, Activation.Softmax],
    [1, Activation.Linear],
  ],
})

describe('createExecutor', () => {
  test('should correctly create an executor', () => {
    const executor = createExecutor(phenotype)
    expect(executor).toBeDefined()
  })

  test('should correctly execute the phenotype', async () => {
    const data = [
      [5.1, 3.5, 1.4, 0.2],
      [4.9, 3.0, 1.4, 0.2],
      [4.7, 3.2, 1.3, 0.2],
      [4.6, 3.1, 1.5, 0.2],
      [5.0, 3.6, 1.4, 0.2],
      [5.4, 3.9, 1.7, 0.4],
      [4.6, 3.4, 1.4, 0.3],
      [5.0, 3.4, 1.5, 0.2],
      [4.4, 2.9, 1.4, 0.2],
      [4.9, 3.1, 1.5, 0.1],
    ]
    const executor = createExecutor(phenotype)

    const outputs = await executor.forwardBatch(data)
    expect(outputs).toBeDefined()
    expect(outputs).toHaveLength(data.length)
    expect(outputs[0]).toHaveLength(3)
    expect(outputs[0]).toBeInstanceOf(Float64Array)
    expect(outputs[0]).not.toHaveProperty('release')
  })

  test('normalizes adjacent softmax groups independently with extreme logits', () => {
    const output = createExecutor(createGroupedSoftmaxPhenotype()).forward([0])

    expect((output[0] as number) + (output[1] as number)).toBeCloseTo(1, 12)
    expect((output[2] as number) + (output[3] as number)).toBeCloseTo(1, 12)
    expect(
      (output[4] as number) + (output[5] as number) + (output[6] as number)
    ).toBeCloseTo(1, 12)
    expect(output[0]).toBeCloseTo(0.7310585786, 9)
    expect(output[2]).toBeCloseTo(0.7310585786, 9)
    expect(output[4]).toBeCloseTo(0.6652409558, 9)
    expect(output[7]).toBe(5)
  })

  describe('when huge weights overflow', () => {
    /** Input 0 reaches output 0 twice through a hidden node, and output 1 once, directly. */
    const createHugePhenotype = (first: number, second: number): Phenotype => ({
      length: 4,
      inputs: [0],
      outputs: [2, 3],
      actions: [
        [PhenotypeActionType.Link, 0, 1, 1e300],
        [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
        [PhenotypeActionType.Link, 1, 2, first],
        [PhenotypeActionType.Link, 1, 2, second],
        [PhenotypeActionType.Activation, 2, 0, Activation.Softmax],
        [PhenotypeActionType.Link, 0, 3, Math.log(3)],
        [PhenotypeActionType.Activation, 3, 0, Activation.Softmax],
      ],
    })

    test('equal signals cancel out', () => {
      const executor = createExecutor(createHugePhenotype(1e300, -1e300))
      const [first, second] = executor.forward([1])

      expect(first).toBeCloseTo(0.25)
      expect(second).toBeCloseTo(0.75)
    })

    test('the strongest signal decides', () => {
      const positive = createExecutor(createHugePhenotype(1e300, 1e300))
      expect([...positive.forward([1])]).toEqual([1, 0])

      const negative = createHugePhenotype(1e300, -1e300)
      negative.actions.splice(4, 0, [PhenotypeActionType.Link, 0, 2, -1000])
      expect([...createExecutor(negative).forward([1])]).toEqual([0, 1])
    })

    test('an input that is not a number still fails', () => {
      const executor = createExecutor(createHugePhenotype(1e300, -1e300))

      expect(() => executor.forward([Number.NaN])).toThrow('must not be NaN')
    })
  })

  test('can write into caller-owned output storage', () => {
    const executor = createExecutor(createGroupedSoftmaxPhenotype())
    const output = new Float64Array(8)

    const result = executor.forwardInto?.([0], output)

    expect(result).toBe(output)
    expect(Array.from(output)).toEqual(Array.from(executor.forward([0])))
  })
})
