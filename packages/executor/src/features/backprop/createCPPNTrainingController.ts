import {
  type IndirectDevelopmentMetrics,
  type LinkCoord,
  type NodeCoord,
  type OwnedGradient,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'

import { PhenotypeTopologyChangeError } from './assertSynchronizedPhenotype.js'
import { createTrainableExecutor } from './createTrainableExecutor.js'

export interface CPPNTrainingController {
  reduceGradients(substrateGradients: Float64Array): OwnedGradient[]
  applyOwnedGradients(
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): PhenotypeAction[]
  getParameterActions(): PhenotypeAction[]
  getSubstrateActions(): PhenotypeAction[]
  getDevelopmentMetrics(): IndirectDevelopmentMetrics
}

export type ValidateCPPNTrainingProposal = (
  generatorActions: PhenotypeAction[],
  synchronizedActions: PhenotypeAction[]
) => void

export interface CPPNTopologyBacktrackingOptions {
  /** Number of smaller proposals attempted after the original step. */
  maxBacktracks: number
  /** Multiplicative learning-rate reduction applied to each retry. */
  factor: number
}

/** Shared topology-preserving line-search policy for indirect phenotypes. */
export const defaultCPPNTopologyBacktrackingOptions = {
  factor: 0.5,
  maxBacktracks: 24,
} as const satisfies CPPNTopologyBacktrackingOptions

export interface CPPNTrainingControllerOptions {
  /** Keep continuous generator learning inside the current phenotype topology. */
  topologyBacktracking?: CPPNTopologyBacktrackingOptions
  /** Threshold decisions that define the fixed expressed-link mask. */
  expressionConstraints?: readonly CPPNExpressionConstraint[]
}

export interface CPPNExpressionConstraint {
  x0: number
  y0: number
  x1: number
  y1: number
  outputIndex: number
  threshold: number
  expressed: boolean
}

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
  validateProposal?: ValidateCPPNTrainingProposal,
  options: CPPNTrainingControllerOptions = {}
): CPPNTrainingController => {
  const topologyBacktracking = options.topologyBacktracking
  const expressionConstraints = options.expressionConstraints ?? []
  if (
    topologyBacktracking != null &&
    (!Number.isInteger(topologyBacktracking.maxBacktracks) ||
      topologyBacktracking.maxBacktracks < 0)
  ) {
    throw new RangeError('maxBacktracks must be a non-negative integer')
  }
  if (
    topologyBacktracking != null &&
    (!Number.isFinite(topologyBacktracking.factor) ||
      topologyBacktracking.factor <= 0 ||
      topologyBacktracking.factor >= 1)
  ) {
    throw new RangeError('topology backtracking factor must be between 0 and 1')
  }
  for (const constraint of expressionConstraints) {
    if (
      !Number.isSafeInteger(constraint.outputIndex) ||
      constraint.outputIndex < 0 ||
      constraint.outputIndex >= cppnPhenotype.outputs.length
    ) {
      throw new RangeError('expression constraint output index is out of range')
    }
    if (!Number.isFinite(constraint.threshold) || constraint.threshold < 0) {
      throw new RangeError(
        'expression constraint threshold must be finite and non-negative'
      )
    }
  }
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
  let numericRefreshCount = 0
  let zeroGradientUpdateCount = 0
  let zeroDisplacementUpdateCount = 0
  let numericRefreshTimeMs = 0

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
      zeroGradientUpdateCount++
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
    const refreshStartedAt = performance.now()

    const maxBacktracks = topologyBacktracking?.maxBacktracks ?? 0
    const backtrackingFactor = topologyBacktracking?.factor ?? 1
    for (let attempt = 0; attempt <= maxBacktracks; attempt++) {
      if (attempt > 0) {
        restoreParameterSnapshot(snapshot)
      }
      const attemptLearningRate =
        learningRate * learningRateScale * backtrackingFactor ** attempt
      try {
        executor.applyOwnedGradients(gradients, attemptLearningRate)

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
        for (const constraint of expressionConstraints) {
          coordinateInputs[0] = constraint.x0
          coordinateInputs[1] = constraint.y0
          coordinateInputs[2] = constraint.x1
          coordinateInputs[3] = constraint.y1
          const output =
            executor.forwardInto?.(coordinateInputs, generatorOutputs) ??
            executor.forward(coordinateInputs)
          const expressed =
            Math.abs(output[constraint.outputIndex] as number) >
            constraint.threshold
          if (expressed !== constraint.expressed) {
            throw new PhenotypeTopologyChangeError(
              'CPPN generator training crossed an expression boundary'
            )
          }
        }
        validateProposal?.(executor.getParameterActions(), synchronized)
        numericRefreshCount++
        numericRefreshTimeMs += performance.now() - refreshStartedAt
        const applied = executor.createParameterSnapshot?.()
        if (applied != null && snapshotsEqual(snapshot, applied)) {
          zeroDisplacementUpdateCount++
        }
        proposalActions = currentSubstrateActions
        currentSubstrateActions = synchronized
        return synchronized
      } catch (error) {
        if (
          error instanceof PhenotypeTopologyChangeError &&
          topologyBacktracking != null
        ) {
          if (attempt < maxBacktracks) continue
          // The current generator can lie directly on an expression boundary,
          // leaving no nonzero step in this gradient direction that preserves
          // the phenotype topology. The constrained continuous update is then
          // the identity; evolution remains responsible for structural moves.
          restoreParameterSnapshot(snapshot)
          zeroDisplacementUpdateCount++
          return currentSubstrateActions
        }
        restoreParameterSnapshot(snapshot)
        throw error
      }
    }

    restoreParameterSnapshot(snapshot)
    throw new Error('CPPN topology backtracking exhausted unexpectedly')
  }

  return {
    reduceGradients,
    applyOwnedGradients,
    getParameterActions: executor.getParameterActions,
    getSubstrateActions: () => currentSubstrateActions,
    getDevelopmentMetrics: () => ({
      numericRefreshCount,
      zeroGradientUpdateCount,
      zeroDisplacementUpdateCount,
      numericRefreshTimeMs,
    }),
  }
}

function snapshotsEqual(
  left: { weights: Float64Array; biases: Float64Array },
  right: { weights: Float64Array; biases: Float64Array }
): boolean {
  if (
    left.weights.length !== right.weights.length ||
    left.biases.length !== right.biases.length
  ) {
    return false
  }
  for (let index = 0; index < left.weights.length; index++) {
    if (left.weights[index] !== right.weights[index]) return false
  }
  for (let index = 0; index < left.biases.length; index++) {
    if (left.biases[index] !== right.biases[index]) return false
  }
  return true
}
