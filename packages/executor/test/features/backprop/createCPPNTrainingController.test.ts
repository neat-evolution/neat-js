import {
  Activation,
  directPhenotypeParameterOwnership,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vitest'
import {
  assertSynchronizedPhenotype,
  PhenotypeTopologyChangeError,
} from '../../../src/features/backprop/assertSynchronizedPhenotype.js'
import { createCPPNTrainingController } from '../../../src/features/backprop/createCPPNTrainingController.js'
import { createTrainableExecutor } from '../../../src/features/backprop/createTrainableExecutor.js'

const createLinearCPPN = (): Phenotype => ({
  length: 6,
  inputs: [0, 1, 2, 3],
  outputs: [4, 5],
  parameterOwnership: directPhenotypeParameterOwnership,
  actions: [
    [PhenotypeActionType.Link, 0, 4, 0.1],
    [PhenotypeActionType.Activation, 4, 0.5, Activation.Linear],
    [PhenotypeActionType.Link, 0, 5, 0],
    [PhenotypeActionType.Activation, 5, 0, Activation.Linear],
  ],
})

describe('createCPPNTrainingController', () => {
  test('regenerates substrate parameters exactly from the updated CPPN', () => {
    const cppn = createLinearCPPN()
    const substrateActions: PhenotypeAction[] = [
      [PhenotypeActionType.Link, 0, 2, 0.4],
      [PhenotypeActionType.Link, 1, 2, 0.6],
      [PhenotypeActionType.Activation, 2, 0, Activation.Linear],
    ]
    const linkCoords = [
      { actionIndex: 0, x0: -1, y0: -1, x1: 0, y1: 1 },
      { actionIndex: 1, x0: 1, y0: -1, x1: 0, y1: 1 },
    ]
    const nodeCoords = [{ actionIndex: 2, x: 0, y: 1 }]
    const controller = createCPPNTrainingController(
      cppn,
      substrateActions,
      linkCoords,
      nodeCoords
    )

    const before = controller.getParameterActions()
    const ownedGradients = controller.reduceGradients(
      new Float64Array([1, -2, 0.5])
    )
    expect(controller.getParameterActions()).toEqual(before)
    const synchronized = controller.applyOwnedGradients(ownedGradients, 0.1)
    const updatedCPPN = createTrainableExecutor({
      ...cppn,
      actions: controller.getParameterActions(),
    })

    expect(synchronized[0]?.[3]).toBeCloseTo(
      updatedCPPN.forward([-1, -1, 0, 1])[0] as number,
      12
    )
    expect(synchronized[1]?.[3]).toBeCloseTo(
      updatedCPPN.forward([1, -1, 0, 1])[0] as number,
      12
    )
    expect(synchronized[2]?.[2]).toBeCloseTo(
      updatedCPPN.forward([0, 0, 0, 1])[1] as number,
      12
    )
    expect(ownedGradients.some(({ value }) => value !== 0)).toBe(true)
    expect(
      ownedGradients.every(({ ownerId }) => ownerId.kind === 'ephemeral-model')
    ).toBe(true)
  })

  test('does not independently preserve incompatible substrate targets', () => {
    const cppn = createLinearCPPN()
    const substrateActions: PhenotypeAction[] = [
      [PhenotypeActionType.Link, 0, 2, 0.5],
      [PhenotypeActionType.Link, 1, 2, 0.5],
    ]
    const controller = createCPPNTrainingController(
      cppn,
      substrateActions,
      [
        { actionIndex: 0, x0: 0, y0: 0, x1: 0, y1: 1 },
        { actionIndex: 1, x0: 0, y0: 0, x1: 0, y1: -1 },
      ],
      []
    )

    const ownedGradients = controller.reduceGradients(new Float64Array([1, -1]))
    const synchronized = controller.applyOwnedGradients(ownedGradients, 0.1)

    // This CPPN produces the same value at both coordinates. Conflicting
    // gradients cancel in generator space instead of inventing a fitted pair.
    expect(synchronized[0]?.[3]).toBe(synchronized[1]?.[3])
    expect(synchronized[0]?.[3]).toBeCloseTo(0.5, 12)
  })

  test('skips generator updates and regeneration for zero substrate gradients', () => {
    const cppn = createLinearCPPN()
    const substrateActions: PhenotypeAction[] = [
      [PhenotypeActionType.Link, 0, 1, 0.5],
      [PhenotypeActionType.Activation, 1, 0.25, Activation.Linear],
    ]
    let validationCount = 0
    const controller = createCPPNTrainingController(
      cppn,
      substrateActions,
      [{ actionIndex: 0, x0: 0, y0: 0, x1: 0, y1: 1 }],
      [{ actionIndex: 1, x: 0, y: 1 }],
      () => {
        validationCount++
      }
    )

    const ownedGradients = controller.reduceGradients(new Float64Array(2))
    const synchronized = controller.applyOwnedGradients(ownedGradients, 1)

    expect(synchronized).toBe(substrateActions)
    expect(ownedGradients).toEqual([])
    expect(validationCount).toBe(0)
  })

  test('uses an identity update when every proposal leaves the current topology', () => {
    const cppn = createLinearCPPN()
    const substrateActions: PhenotypeAction[] = [
      [PhenotypeActionType.Link, 0, 1, 0.5],
    ]
    let validationCount = 0
    const controller = createCPPNTrainingController(
      cppn,
      substrateActions,
      [{ actionIndex: 0, x0: 0, y0: 0, x1: 0, y1: 1 }],
      [],
      () => {
        validationCount++
        throw new PhenotypeTopologyChangeError('fixture boundary crossing')
      },
      { topologyBacktracking: { factor: 0.5, maxBacktracks: 3 } }
    )
    const before = controller.getParameterActions()
    const gradients = controller.reduceGradients(new Float64Array([1]))

    expect(controller.applyOwnedGradients(gradients, 1)).toBe(substrateActions)
    expect(controller.getParameterActions()).toEqual(before)
    expect(validationCount).toBe(4)
  })

  test('rejects a writeback that would rebuild different topology', () => {
    const liveActions: PhenotypeAction[] = [
      [PhenotypeActionType.Link, 0, 1, 0.5],
      [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
    ]
    const rebuilt: Phenotype = {
      length: 2,
      inputs: [0],
      outputs: [1],
      parameterOwnership: directPhenotypeParameterOwnership,
      actions: [[PhenotypeActionType.Activation, 1, 0, Activation.Linear]],
    }

    expect(() =>
      assertSynchronizedPhenotype(liveActions, rebuilt, 'HyperNEAT')
    ).toThrow(/changed substrate topology/)
  })
})
