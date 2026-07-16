import {
  type LinkCoord,
  type NodeCoord,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type WritebackPayload,
} from '@neat-evolution/core'

import { createTrainableExecutor } from './createTrainableExecutor.js'

export interface CPPNProjectionOptions {
  learningRate: number
  epochs: number
  tolerance: number
}

/**
 * Fit one CPPN to the continuous parameters of a fixed, trained substrate.
 * Expression decisions and topology stay fixed for the projection window.
 */
export function projectCPPN(
  cppnPhenotype: Phenotype,
  linkCoords: LinkCoord[],
  nodeCoords: NodeCoord[],
  trainedActions: PhenotypeAction[],
  options: CPPNProjectionOptions
): WritebackPayload {
  const coordinateCount = linkCoords.length + nodeCoords.length
  if (coordinateCount === 0 || options.epochs <= 0) {
    return { actions: cppnPhenotype.actions }
  }

  const executor = createTrainableExecutor(cppnPhenotype)
  const errors = new Float64Array(2)
  const linkScale = linkCoords.length === 0 ? 0 : 1 / linkCoords.length
  const nodeScale = nodeCoords.length === 0 ? 0 : 1 / nodeCoords.length
  const toleranceSquared = options.tolerance * options.tolerance

  for (let epoch = 0; epoch < options.epochs; epoch++) {
    executor.zeroGradients()
    let linkSquaredError = 0
    let nodeSquaredError = 0

    for (const coord of linkCoords) {
      const action = trainedActions[coord.actionIndex]
      if (action?.[0] !== PhenotypeActionType.Link) {
        throw new Error(
          `Expected trained link action at index ${coord.actionIndex}`
        )
      }
      const output = executor.forward([coord.x0, coord.y0, coord.x1, coord.y1])
      const error = (output[0] as number) - action[3]
      linkSquaredError += error * error
      errors[0] = error * linkScale
      errors[1] = 0
      executor.accumulateBackward(errors)
    }

    for (const coord of nodeCoords) {
      const action = trainedActions[coord.actionIndex]
      if (action?.[0] !== PhenotypeActionType.Activation) {
        throw new Error(
          `Expected trained activation action at index ${coord.actionIndex}`
        )
      }
      const output = executor.forward([0, 0, coord.x, coord.y])
      const error = (output[1] as number) - action[2]
      nodeSquaredError += error * error
      errors[0] = 0
      errors[1] = error * nodeScale
      executor.accumulateBackward(errors)
    }

    const linkMSE = linkSquaredError * linkScale
    const nodeMSE = nodeSquaredError * nodeScale
    if (Math.max(linkMSE, nodeMSE) <= toleranceSquared) {
      break
    }
    executor.applyGradients(options.learningRate)
  }

  return executor.getUpdatedActions()
}
