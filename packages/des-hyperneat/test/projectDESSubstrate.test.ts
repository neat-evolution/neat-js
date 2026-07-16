import {
  Activation,
  type LinkCoord,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import { describe, expect, test } from 'vitest'

import { projectDESSubstrate } from '../src/projectDESSubstrate.js'

const createLinearCPPN = (): Phenotype => ({
  length: 6,
  inputs: [0, 1, 2, 3],
  outputs: [4, 5],
  actions: [
    [PhenotypeActionType.Link, 0, 4, 0.1],
    [PhenotypeActionType.Activation, 4, 0.5, Activation.Linear],
    [PhenotypeActionType.Link, 0, 5, 0],
    [PhenotypeActionType.Activation, 5, 0.2, Activation.Linear],
  ],
})

const projectMultiplicativeLinks = (
  linkWeight: number,
  originalWeights: [number, number],
  trainedWeights: [number, number]
) => {
  const cppn = createLinearCPPN()
  const originalActions: PhenotypeAction[] = originalWeights.map(
    (weight, index) => [PhenotypeActionType.Link, index, 2, weight]
  )
  const trainedActions: PhenotypeAction[] = trainedWeights.map(
    (weight, index) => [PhenotypeActionType.Link, index, 2, weight]
  )
  const linkCoords: LinkCoord[] = [
    {
      actionIndex: 0,
      x0: -1,
      y0: -1,
      x1: 0,
      y1: 1,
      sourceKey: 7,
      sourceType: 'link',
      subCPPNOutput: 0.4,
      linkWeight,
      topologyFromNodeKey: 1,
      topologyToNodeKey: 2,
    },
    {
      actionIndex: 1,
      x0: 1,
      y0: -1,
      x1: 0,
      y1: 1,
      sourceKey: 7,
      sourceType: 'link',
      subCPPNOutput: 0.6,
      linkWeight,
      topologyFromNodeKey: 1,
      topologyToNodeKey: 2,
    },
  ]
  const payload = projectDESSubstrate({
    learningRate: 0.1,
    epochs: 100,
    tolerance: 1e-6,
    originalActions,
    trainedActions,
    linkCoords,
    nodeCoords: [],
    subCPPNPhenotypes: new Map([[7, cppn]]),
    getTopologyNodeBias: () => 0,
  })
  const projectedActions = payload.auxiliary?.find(([key]) => key === 7)?.[1]
  if (projectedActions == null) throw new Error('Expected projected CPPN')
  const projected = createExecutor({ ...cppn, actions: projectedActions })
  const topologyDelta = payload.topologyLinkWeightDeltas?.[0]?.[2] ?? 0
  const projectedLinkWeight = linkWeight + topologyDelta

  return linkCoords.map(
    (coord) =>
      (projected.forward([
        coord.x0,
        coord.y0,
        coord.x1,
        coord.y1,
      ])[0] as number) * projectedLinkWeight
  )
}

describe('projectDESSubstrate', () => {
  test('fits the CPPN output and multiplicative topology-link residual', () => {
    const rebuilt = projectMultiplicativeLinks(2, [0.8, 1.2], [0.7, 1])

    expect(rebuilt[0]).toBeCloseTo(0.7, 4)
    expect(rebuilt[1]).toBeCloseTo(1, 4)
  })

  test('can recover a newly nonzero substrate from a zero topology scalar', () => {
    const rebuilt = projectMultiplicativeLinks(0, [0, 0], [0.2, 0.4])

    expect(rebuilt[0]).toBeCloseTo(0.2, 4)
    expect(rebuilt[1]).toBeCloseTo(0.4, 4)
  })

  test('uses the additive topology-node bias for the least-squares residual', () => {
    const cppn = createLinearCPPN()
    const originalActions: PhenotypeAction[] = [
      [PhenotypeActionType.Activation, 0, 0.5, Activation.Linear],
      [PhenotypeActionType.Activation, 1, 0.5, Activation.Linear],
    ]
    const trainedActions: PhenotypeAction[] = [
      [PhenotypeActionType.Activation, 0, 0.3, Activation.Linear],
      [PhenotypeActionType.Activation, 1, 0.5, Activation.Linear],
    ]
    const payload = projectDESSubstrate({
      learningRate: 0.1,
      epochs: 100,
      tolerance: 1e-6,
      originalActions,
      trainedActions,
      linkCoords: [],
      nodeCoords: [
        {
          actionIndex: 0,
          x: -1,
          y: 1,
          sourceKey: 8,
          sourceType: 'node',
          targetNodeKey: 9,
        },
        {
          actionIndex: 1,
          x: 1,
          y: 1,
          sourceKey: 8,
          sourceType: 'node',
          targetNodeKey: 9,
        },
      ],
      subCPPNPhenotypes: new Map([[8, cppn]]),
      getTopologyNodeBias: () => 0.3,
    })
    const projectedActions = payload.auxiliary?.[0]?.[1]
    if (projectedActions == null) throw new Error('Expected projected CPPN')
    const cppnBias = createExecutor({
      ...cppn,
      actions: projectedActions,
    }).forward([0, 0, 0, 1])[1] as number
    const topologyDelta = payload.nodeBiasDeltas?.[0]?.[1] ?? 0

    expect(cppnBias + 0.3 + topologyDelta).toBeCloseTo(0.4, 4)
  })
})
