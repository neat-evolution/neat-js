import {
  type LinkCoord,
  type NodeCoord,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type WritebackPayload,
} from '@neat-evolution/core'

import { createTrainableExecutor } from './createTrainableExecutor.js'

export interface CPPNTrainingController {
  synchronize(
    substrateGradients: Float64Array,
    learningRate: number
  ): PhenotypeAction[]
  getUpdatedActions(): WritebackPayload
}

export type ValidateCPPNTrainingProposal = (
  writeback: WritebackPayload,
  synchronizedActions: PhenotypeAction[]
) => void

/**
 * Train one CPPN from substrate gradients and regenerate every expressed
 * substrate parameter from the updated CPPN. The substrate and generator
 * therefore cannot drift into independently represented states.
 */
export const createCPPNTrainingController = (
  cppnPhenotype: Phenotype,
  substrateActions: PhenotypeAction[],
  linkCoords: LinkCoord[],
  nodeCoords: NodeCoord[],
  validateProposal?: ValidateCPPNTrainingProposal
): CPPNTrainingController => {
  const executor = createTrainableExecutor(cppnPhenotype)
  const errors = new Float64Array(2)
  const coordinateCount = linkCoords.length + nodeCoords.length
  const learningRateScale = coordinateCount === 0 ? 1 : 1 / coordinateCount

  const synchronize = (
    substrateGradients: Float64Array,
    learningRate: number
  ): PhenotypeAction[] => {
    const createParameterSnapshot = executor.createParameterSnapshot
    const restoreParameterSnapshot = executor.restoreParameterSnapshot
    if (createParameterSnapshot == null || restoreParameterSnapshot == null) {
      throw new Error(
        'CPPN training requires transactional parameter snapshots'
      )
    }
    const snapshot = createParameterSnapshot()
    executor.zeroGradients()

    try {
      for (const coord of linkCoords) {
        const gradient = substrateGradients[coord.actionIndex] ?? 0
        if (gradient === 0) continue
        executor.forwardInPlace?.([coord.x0, coord.y0, coord.x1, coord.y1])
        errors[0] = gradient
        errors[1] = 0
        executor.accumulateBackward(errors)
      }

      for (const coord of nodeCoords) {
        const gradient = substrateGradients[coord.actionIndex] ?? 0
        if (gradient === 0) continue
        executor.forwardInPlace?.([0, 0, coord.x, coord.y])
        errors[0] = 0
        errors[1] = gradient
        executor.accumulateBackward(errors)
      }

      executor.applyGradients(learningRate * learningRateScale)

      const synchronized = substrateActions.map(
        (action) => [...action] as PhenotypeAction
      )
      for (const coord of linkCoords) {
        const action = synchronized[coord.actionIndex]
        if (action?.[0] !== PhenotypeActionType.Link) {
          throw new Error(
            `Expected substrate link action at index ${coord.actionIndex}`
          )
        }
        action[3] = executor.forward([
          coord.x0,
          coord.y0,
          coord.x1,
          coord.y1,
        ])[0] as number
      }
      for (const coord of nodeCoords) {
        const action = synchronized[coord.actionIndex]
        if (action?.[0] !== PhenotypeActionType.Activation) {
          throw new Error(
            `Expected substrate activation action at index ${coord.actionIndex}`
          )
        }
        action[2] = executor.forward([0, 0, coord.x, coord.y])[1] as number
      }
      validateProposal?.(executor.getUpdatedActions(), synchronized)
      return synchronized
    } catch (error) {
      restoreParameterSnapshot(snapshot)
      throw error
    }
  }

  return {
    synchronize,
    getUpdatedActions: executor.getUpdatedActions,
  }
}
