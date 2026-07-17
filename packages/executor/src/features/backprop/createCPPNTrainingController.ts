import {
  type LinkCoord,
  type NodeCoord,
  type OwnedGradient,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'

import { createTrainableExecutor } from './createTrainableExecutor.js'

export interface CPPNTrainingController {
  reduceGradients(substrateGradients: Float64Array): OwnedGradient[]
  applyOwnedGradients(
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): PhenotypeAction[]
  getParameterActions(): PhenotypeAction[]
}

export type ValidateCPPNTrainingProposal = (
  generatorActions: PhenotypeAction[],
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
  const coordinateInputs = new Float64Array(4)
  const generatorOutputs = new Float64Array(2)
  const coordinateCount = linkCoords.length + nodeCoords.length
  const learningRateScale = coordinateCount === 0 ? 1 : 1 / coordinateCount
  let currentSubstrateActions = substrateActions
  let proposalActions = substrateActions.map(
    (action) => [...action] as PhenotypeAction
  )

  const reduceGradients = (
    substrateGradients: Float64Array
  ): OwnedGradient[] => {
    let hasOwnedGradient = false
    for (const coord of linkCoords) {
      if ((substrateGradients[coord.actionIndex] ?? 0) !== 0) {
        hasOwnedGradient = true
        break
      }
    }
    if (!hasOwnedGradient) {
      for (const coord of nodeCoords) {
        if ((substrateGradients[coord.actionIndex] ?? 0) !== 0) {
          hasOwnedGradient = true
          break
        }
      }
    }
    if (!hasOwnedGradient) {
      executor.zeroGradients()
      return []
    }

    executor.zeroGradients()
    for (const coord of linkCoords) {
      const gradient = substrateGradients[coord.actionIndex] ?? 0
      if (gradient === 0) continue
      coordinateInputs[0] = coord.x0
      coordinateInputs[1] = coord.y0
      coordinateInputs[2] = coord.x1
      coordinateInputs[3] = coord.y1
      executor.forwardInPlace?.(coordinateInputs)
      errors[0] = gradient
      errors[1] = 0
      executor.accumulateBackward(errors)
    }

    for (const coord of nodeCoords) {
      const gradient = substrateGradients[coord.actionIndex] ?? 0
      if (gradient === 0) continue
      coordinateInputs[0] = 0
      coordinateInputs[1] = 0
      coordinateInputs[2] = coord.x
      coordinateInputs[3] = coord.y
      executor.forwardInPlace?.(coordinateInputs)
      errors[0] = 0
      errors[1] = gradient
      executor.accumulateBackward(errors)
    }

    return executor.getOwnedGradients()
  }

  const applyOwnedGradients = (
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): PhenotypeAction[] => {
    if (!gradients.some(({ value }) => value !== 0)) {
      executor.applyOwnedGradients(gradients, 0)
      return currentSubstrateActions
    }

    const createParameterSnapshot = executor.createParameterSnapshot
    const restoreParameterSnapshot = executor.restoreParameterSnapshot
    if (createParameterSnapshot == null || restoreParameterSnapshot == null) {
      throw new Error(
        'CPPN training requires transactional parameter snapshots'
      )
    }
    const snapshot = createParameterSnapshot()

    try {
      executor.applyOwnedGradients(gradients, learningRate * learningRateScale)

      const synchronized = proposalActions
      for (const coord of linkCoords) {
        const action = synchronized[coord.actionIndex]
        if (action?.[0] !== PhenotypeActionType.Link) {
          throw new Error(
            `Expected substrate link action at index ${coord.actionIndex}`
          )
        }
        coordinateInputs[0] = coord.x0
        coordinateInputs[1] = coord.y0
        coordinateInputs[2] = coord.x1
        coordinateInputs[3] = coord.y1
        const output =
          executor.forwardInto?.(coordinateInputs, generatorOutputs) ??
          executor.forward(coordinateInputs)
        action[3] = output[0] as number
      }
      for (const coord of nodeCoords) {
        const action = synchronized[coord.actionIndex]
        if (action?.[0] !== PhenotypeActionType.Activation) {
          throw new Error(
            `Expected substrate activation action at index ${coord.actionIndex}`
          )
        }
        coordinateInputs[0] = 0
        coordinateInputs[1] = 0
        coordinateInputs[2] = coord.x
        coordinateInputs[3] = coord.y
        const output =
          executor.forwardInto?.(coordinateInputs, generatorOutputs) ??
          executor.forward(coordinateInputs)
        action[2] = output[1] as number
      }
      validateProposal?.(executor.getParameterActions(), synchronized)
      proposalActions = currentSubstrateActions
      currentSubstrateActions = synchronized
      return synchronized
    } catch (error) {
      restoreParameterSnapshot(snapshot)
      throw error
    }
  }

  return {
    reduceGradients,
    applyOwnedGradients,
    getParameterActions: executor.getParameterActions,
  }
}
