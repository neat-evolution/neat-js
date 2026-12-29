import {
  Activation,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import { createExecutor } from '../src/index.ts'

describe('createExecutor recurrence', () => {
  test('feedforward reset is a safe no-op', () => {
    const phenotype: Phenotype = {
      length: 2,
      inputs: [0],
      outputs: [1],
      actions: [
        [PhenotypeActionType.Activation, 0, 0, Activation.None],
        [PhenotypeActionType.Link, 0, 1, 2],
        [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
      ],
    }

    const executor = createExecutor(phenotype)
    expect(Array.from(executor.forward([3]))).toEqual([6])
    executor.reset?.()
    expect(Array.from(executor.forward([4]))).toEqual([8])
  })

  test('self-loop accumulates 1-tick delayed state and reset clears it', () => {
    // node 0: input
    // node 1: output = input[t] + 0.5 * output[t - 1]
    const phenotype: Phenotype = {
      length: 2,
      inputs: [0],
      outputs: [1],
      actions: [
        [PhenotypeActionType.Activation, 0, 0, Activation.None],
        [PhenotypeActionType.Link, 0, 1, 1],
        [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
      ],
      recurrentLinks: [[1, 1, 0.5]],
    }

    const executor = createExecutor(phenotype)

    // t=0: prev[1]=0 => 2 + 0.5*0 = 2
    expect(executor.forward([2])[0]).toBeCloseTo(2, 12)
    // t=1: prev[1]=2 => 0 + 0.5*2 = 1
    expect(executor.forward([0])[0]).toBeCloseTo(1, 12)
    // t=2: prev[1]=1 => 4 + 0.5*1 = 4.5
    expect(executor.forward([4])[0]).toBeCloseTo(4.5, 12)
    // t=3: prev[1]=4.5 => 0 + 0.5*4.5 = 2.25
    expect(executor.forward([0])[0]).toBeCloseTo(2.25, 12)

    executor.reset?.()

    // After reset, memory is cleared back to 0
    expect(executor.forward([2])[0]).toBeCloseTo(2, 12)
    expect(executor.forward([0])[0]).toBeCloseTo(1, 12)
  })

  test('1-tick pure delay via hidden node recurrent edge', () => {
    // node 0: input
    // node 1: hidden = input[t]
    // node 2: output = hidden[t - 1]
    const phenotype: Phenotype = {
      length: 3,
      inputs: [0],
      outputs: [2],
      actions: [
        [PhenotypeActionType.Activation, 0, 0, Activation.None],
        [PhenotypeActionType.Link, 0, 1, 1],
        [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
        [PhenotypeActionType.Activation, 2, 0, Activation.Linear],
      ],
      recurrentLinks: [[1, 2, 1]],
    }

    const executor = createExecutor(phenotype)
    const inputs = [1, -1, 0.5, 0]
    const expected = [0, 1, -1, 0.5]

    for (let t = 0; t < inputs.length; t++) {
      expect(executor.forward([inputs[t] as number])[0]).toBeCloseTo(
        expected[t] as number,
        12
      )
    }

    executor.reset?.()
    expect(executor.forward([0])[0]).toBeCloseTo(0, 12)
  })

  test('back-edge across two hidden nodes propagates with 1-tick delay', () => {
    // node 0: input
    // node 1: H1 = input[t] + 1 * H2[t - 1]
    // node 2: H2 = 2 * H1[t]
    // node 3: output = H2[t]
    const phenotype: Phenotype = {
      length: 4,
      inputs: [0],
      outputs: [3],
      actions: [
        [PhenotypeActionType.Activation, 0, 0, Activation.None],
        [PhenotypeActionType.Link, 0, 1, 1],
        [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
        [PhenotypeActionType.Link, 1, 2, 2],
        [PhenotypeActionType.Activation, 2, 0, Activation.Linear],
        [PhenotypeActionType.Link, 2, 3, 1],
        [PhenotypeActionType.Activation, 3, 0, Activation.Linear],
      ],
      recurrentLinks: [[2, 1, 1]],
    }

    const executor = createExecutor(phenotype)

    // t=0: H2[prev]=0 -> H1=1 -> H2=2 -> out=2
    expect(executor.forward([1])[0]).toBeCloseTo(2, 12)
    // t=1: H2[prev]=2 -> H1=0+2=2 -> H2=4 -> out=4
    expect(executor.forward([0])[0]).toBeCloseTo(4, 12)
    // t=2: H2[prev]=4 -> H1=0+4=4 -> H2=8 -> out=8
    expect(executor.forward([0])[0]).toBeCloseTo(8, 12)
    // t=3: H2[prev]=8 -> H1=-3+8=5 -> H2=10 -> out=10
    expect(executor.forward([-3])[0]).toBeCloseTo(10, 12)
  })
})
