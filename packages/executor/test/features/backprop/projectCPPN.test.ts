import {
  Activation,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'

import { createTrainableExecutor } from '../../../src/features/backprop/createTrainableExecutor.js'
import { projectCPPN } from '../../../src/features/backprop/projectCPPN.js'

const createLinearCPPN = (): Phenotype => ({
  length: 6,
  inputs: [0, 1, 2, 3],
  outputs: [4, 5],
  actions: [
    [PhenotypeActionType.Link, 0, 4, 0.1],
    [PhenotypeActionType.Activation, 4, 0.5, Activation.Linear],
    [PhenotypeActionType.Link, 0, 5, 0],
    [PhenotypeActionType.Activation, 5, 0, Activation.Linear],
  ],
})

describe('projectCPPN', () => {
  test('fits trained substrate weights and biases in one full-batch projection', () => {
    const cppn = createLinearCPPN()
    const trainedActions: PhenotypeAction[] = [
      [PhenotypeActionType.Link, 0, 2, 0.3],
      [PhenotypeActionType.Link, 1, 2, 0.6],
      [PhenotypeActionType.Activation, 2, -0.1, Activation.Linear],
    ]

    const projected = projectCPPN(
      cppn,
      [
        { actionIndex: 0, x0: -1, y0: -1, x1: 0, y1: 1 },
        { actionIndex: 1, x0: 1, y0: -1, x1: 0, y1: 1 },
      ],
      [{ actionIndex: 2, x: 0, y: 1 }],
      trainedActions,
      { learningRate: 0.1, epochs: 100, tolerance: 1e-6 }
    )
    const executor = createTrainableExecutor({
      ...cppn,
      actions: projected.actions,
    })

    expect(executor.forward([-1, -1, 0, 1])[0]).toBeCloseTo(0.3, 4)
    expect(executor.forward([1, -1, 0, 1])[0]).toBeCloseTo(0.6, 4)
    expect(executor.forward([0, 0, 0, 1])[1]).toBeCloseTo(-0.1, 4)
  })

  test('returns the original CPPN when projection is disabled', () => {
    const cppn = createLinearCPPN()

    expect(
      projectCPPN(
        cppn,
        [{ actionIndex: 0, x0: 0, y0: 0, x1: 1, y1: 1 }],
        [],
        [[PhenotypeActionType.Link, 0, 1, 2]],
        { learningRate: 0.1, epochs: 0, tolerance: 1e-6 }
      ).actions
    ).toEqual(cppn.actions)
  })
})
