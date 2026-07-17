import {
  Activation,
  createDirectGenomeUpdate,
  ownedGradientsFromActions,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type WritebackPayload,
} from '@neat-evolution/core'
import type {
  BatchInputs,
  BatchOutputs,
  StaticExecutor,
} from '../../Executor.js'
import {
  createSoftmaxGroups,
  normalizeSoftmaxGroups,
} from '../../softmaxGroups.js'
import {
  type ActivationFunction,
  toActivationFunction,
} from '../../toActivationFunction.js'
import type {
  TrainableExecutor,
  TrainableParameterSnapshot,
} from './TrainableExecutor.js'
import type { ActivationDerivative } from './toActivationDerivative.js'
import { toActivationDerivative } from './toActivationDerivative.js'

const LINK_ACTION = 0
const ACTIVATION_ACTION = 1

export function createTrainableExecutor(
  phenotype: Phenotype
): TrainableExecutor {
  if (phenotype.parameterOwnership.kind === 'inference-only') {
    throw new Error(
      `Cannot create a trainable executor for an inference-only phenotype without parameter ownership: ${phenotype.parameterOwnership.reason}`
    )
  }
  if (
    phenotype.parameterOwnership.kind === 'indirect' &&
    (phenotype.synchronizeBackward == null ||
      phenotype.transformWriteback == null)
  ) {
    throw new Error(
      'Indirect parameter ownership requires backward synchronization and writeback transformation'
    )
  }

  const nodeCount = phenotype.length
  const outputsCount = phenotype.outputs.length
  const inputsCount = phenotype.inputs.length
  const actionCount = phenotype.actions.length

  // Pre-compiled action data (same as createExecutor)
  const actionTypes = new Uint8Array(actionCount)
  const actionNodeOrFrom = new Int32Array(actionCount)
  const actionTo = new Int32Array(actionCount)
  const actionWeights = new Float64Array(actionCount)
  const actionBiases = new Float64Array(actionCount)
  const trainableActionBiases = new Uint8Array(actionCount)
  const activationFns: Array<ActivationFunction | undefined> = new Array(
    actionCount
  )
  const derivativeFns: Array<ActivationDerivative | undefined> = new Array(
    actionCount
  )

  // Build output node → output index mapping
  const phenotypeOutputs = phenotype.outputs
  const outputIndexByNode = new Map<number, number>()
  for (let i = 0; i < outputsCount; i++) {
    const outputNode = phenotypeOutputs[i]
    if (outputNode !== undefined) {
      outputIndexByNode.set(outputNode, i)
    }
  }

  // Scan output activations per output index to build softmax groups
  const outputActivations = new Array<Activation>(outputsCount)
  const inputNodes = new Set(phenotype.inputs)

  for (let i = 0; i < actionCount; i++) {
    const action = phenotype.actions[i]
    if (action == null) {
      continue
    }

    actionTypes[i] =
      action[0] === PhenotypeActionType.Activation
        ? ACTIVATION_ACTION
        : LINK_ACTION
    actionNodeOrFrom[i] = action[1]

    if (action[0] === PhenotypeActionType.Activation) {
      actionBiases[i] = action[2]
      trainableActionBiases[i] = inputNodes.has(action[1]) ? 0 : 1
      activationFns[i] = toActivationFunction(action[3])
      derivativeFns[i] = toActivationDerivative(action[3])
      const outputIdx = outputIndexByNode.get(action[1])
      if (outputIdx !== undefined) {
        outputActivations[outputIdx] = action[3]
      }
    } else {
      actionTo[i] = action[2]
      actionWeights[i] = action[3]
    }
  }

  const softmaxGroups = createSoftmaxGroups(phenotype, outputActivations)

  // Whether to update biases during backward pass
  const trainableBiases = phenotype.trainableBiases !== false

  // Per-action gradient storage (populated during backward, read via getWeightGradients)
  const weightGradients = new Float64Array(actionCount)

  // Per-node state for forward/backward passes
  const preActivation = new Float64Array(nodeCount)
  const postActivation = new Float64Array(nodeCount)
  const errors = new Float64Array(nodeCount)
  const softmaxProbs = new Float64Array(outputsCount)

  const forward = (inputs: number[] | Float64Array): Float64Array => {
    // Clear state
    preActivation.fill(0)
    postActivation.fill(0)

    // Copy inputs — input nodes have no activation, so pre = post = input value
    const inputsMap = phenotype.inputs
    for (let i = 0; i < inputsCount; i++) {
      const inputIndex = inputsMap[i]
      if (inputIndex !== undefined) {
        const value = inputs[inputIndex] ?? 0
        preActivation[i] = value
        postActivation[i] = value
      }
    }

    // Forward pass: process actions in topological order
    for (let i = 0; i < actionCount; i++) {
      if (actionTypes[i] === LINK_ACTION) {
        const from = actionNodeOrFrom[i] as number
        const to = actionTo[i] as number
        const weight = actionWeights[i] as number
        preActivation[to] =
          (preActivation[to] as number) +
          (postActivation[from] as number) * weight
      } else {
        const node = actionNodeOrFrom[i] as number
        const fn = activationFns[i] as ActivationFunction
        const bias = actionBiases[i] as number
        const z = (preActivation[node] as number) + bias
        preActivation[node] = z
        postActivation[node] = fn(z)
      }
    }

    const output = new Float64Array(outputsCount)
    for (let i = 0; i < outputsCount; i++) {
      const o = phenotypeOutputs[i]
      if (o !== undefined) {
        const value = postActivation[o]
        output[i] =
          outputActivations[i] === Activation.Softmax ||
          (value !== undefined && Number.isFinite(value))
            ? (value as number)
            : 0
      } else {
        output[i] = 0
      }
    }

    if (softmaxGroups.length > 0) {
      normalizeSoftmaxGroups(output, softmaxGroups)
    }

    // Store softmax probabilities for backward Jacobian
    for (const group of softmaxGroups) {
      for (let i = group.start; i < group.end; i++) {
        softmaxProbs[i] = output[i] as number
      }
    }

    return output
  }

  /**
   * Run the forward pass to populate internal state (preActivation, postActivation)
   * without allocating an output array. Used by chainBackward where only the
   * internal state is needed for the subsequent gradient computation.
   */
  const forwardInPlace = (inputs: number[] | Float64Array): void => {
    preActivation.fill(0)
    postActivation.fill(0)

    const inputsMap = phenotype.inputs
    for (let i = 0; i < inputsCount; i++) {
      const inputIndex = inputsMap[i]
      if (inputIndex !== undefined) {
        const value = inputs[inputIndex] ?? 0
        preActivation[i] = value
        postActivation[i] = value
      }
    }

    for (let i = 0; i < actionCount; i++) {
      if (actionTypes[i] === LINK_ACTION) {
        const from = actionNodeOrFrom[i] as number
        const to = actionTo[i] as number
        const weight = actionWeights[i] as number
        preActivation[to] =
          (preActivation[to] as number) +
          (postActivation[from] as number) * weight
      } else {
        const node = actionNodeOrFrom[i] as number
        const fn = activationFns[i] as ActivationFunction
        const bias = actionBiases[i] as number
        const z = (preActivation[node] as number) + bias
        preActivation[node] = z
        postActivation[node] = fn(z)
      }
    }

    softmaxProbs.fill(0)
    for (const group of softmaxGroups) {
      for (let i = group.start; i < group.end; i++) {
        const o = phenotypeOutputs[i]
        if (o !== undefined) {
          const value = postActivation[o]
          softmaxProbs[i] =
            value !== undefined && !Number.isNaN(value) ? value : 0
        } else {
          softmaxProbs[i] = 0
        }
      }
    }
    normalizeSoftmaxGroups(softmaxProbs, softmaxGroups)
  }

  function createStaticExecutorSnapshot(
    snapshotWeights: Float64Array,
    snapshotBiases: Float64Array
  ): StaticExecutor {
    const snapshotPreActivation = new Float64Array(nodeCount)
    const snapshotPostActivation = new Float64Array(nodeCount)

    const snapshotForward = (inputs: number[] | Float64Array): Float64Array => {
      snapshotPreActivation.fill(0)
      snapshotPostActivation.fill(0)

      const inputsMap = phenotype.inputs
      for (let i = 0; i < inputsCount; i++) {
        const inputIndex = inputsMap[i]
        if (inputIndex !== undefined) {
          const value = inputs[inputIndex] ?? 0
          snapshotPreActivation[i] = value
          snapshotPostActivation[i] = value
        }
      }

      for (let i = 0; i < actionCount; i++) {
        if (actionTypes[i] === LINK_ACTION) {
          const from = actionNodeOrFrom[i] as number
          const to = actionTo[i] as number
          const weight = snapshotWeights[i] as number
          snapshotPreActivation[to] =
            (snapshotPreActivation[to] as number) +
            (snapshotPostActivation[from] as number) * weight
        } else {
          const node = actionNodeOrFrom[i] as number
          const fn = activationFns[i] as ActivationFunction
          const bias = snapshotBiases[i] as number
          const z = (snapshotPreActivation[node] as number) + bias
          snapshotPreActivation[node] = z
          snapshotPostActivation[node] = fn(z)
        }
      }

      const output = new Float64Array(outputsCount)
      for (let i = 0; i < outputsCount; i++) {
        const o = phenotypeOutputs[i]
        if (o !== undefined) {
          const value = snapshotPostActivation[o]
          output[i] =
            outputActivations[i] === Activation.Softmax ||
            (value !== undefined && Number.isFinite(value))
              ? (value as number)
              : 0
        }
      }

      normalizeSoftmaxGroups(output, softmaxGroups)

      return output
    }

    const snapshotForwardBatch = (batch: BatchInputs): BatchOutputs => {
      return batch.map((input) => snapshotForward(input))
    }

    return {
      forward: snapshotForward,
      forwardBatch: snapshotForwardBatch,
    }
  }

  /**
   * Core gradient computation: backpropagate output errors through the network,
   * accumulating per-action gradients into weightGradients. Does NOT update weights.
   * Does NOT zero weightGradients — caller decides whether to zero or accumulate.
   */
  const computeGradients = (outputErrors: Float64Array): void => {
    // Initialize per-node errors to zero (not weightGradients — that's the caller's choice)
    errors.fill(0)

    // Inject output errors (dL/d_postActivation for output nodes)
    for (let i = 0; i < outputsCount; i++) {
      const o = phenotypeOutputs[i]
      if (o !== undefined) {
        errors[o] = outputErrors[i] as number
      }
    }

    // Apply Softmax Jacobian per group: convert dL/dp → dL/dz
    for (const group of softmaxGroups) {
      let dot = 0
      for (let i = group.start; i < group.end; i++) {
        const o = phenotypeOutputs[i]
        if (o !== undefined) {
          dot += (errors[o] as number) * (softmaxProbs[i] as number)
        }
      }
      for (let i = group.start; i < group.end; i++) {
        const o = phenotypeOutputs[i]
        if (o !== undefined) {
          errors[o] =
            (softmaxProbs[i] as number) * ((errors[o] as number) - dot)
        }
      }
    }

    // Walk actions in reverse topological order — accumulate gradients
    for (let i = actionCount - 1; i >= 0; i--) {
      if (actionTypes[i] === ACTIVATION_ACTION) {
        const node = actionNodeOrFrom[i] as number
        const dfn = derivativeFns[i] as ActivationDerivative
        const z = preActivation[node] as number
        const a = postActivation[node] as number
        const preError = (errors[node] as number) * dfn(z, a)
        errors[node] = preError
        if (trainableBiases && trainableActionBiases[i] === 1) {
          weightGradients[i] = (weightGradients[i] as number) + preError
        }
      } else {
        const from = actionNodeOrFrom[i] as number
        const to = actionTo[i] as number
        const weight = actionWeights[i] as number
        const errorTo = errors[to] as number
        const weightGrad = errorTo * (postActivation[from] as number)
        weightGradients[i] = (weightGradients[i] as number) + weightGrad
        errors[from] = (errors[from] as number) + errorTo * weight
      }
    }
  }

  const applySynchronizedActions = (actions: PhenotypeAction[]): void => {
    if (actions.length !== actionCount) {
      throw new Error(
        `Expected ${actionCount} synchronized actions, received ${actions.length}`
      )
    }
    for (let i = 0; i < actionCount; i++) {
      const action = actions[i]
      if (action == null) {
        throw new Error(`Missing synchronized action at index ${i}`)
      }
      if (actionTypes[i] === ACTIVATION_ACTION) {
        if (action[0] !== PhenotypeActionType.Activation) {
          throw new Error(`Expected synchronized activation at index ${i}`)
        }
        actionBiases[i] = action[2]
      } else {
        if (action[0] !== PhenotypeActionType.Link) {
          throw new Error(`Expected synchronized link at index ${i}`)
        }
        actionWeights[i] = action[3]
      }
    }
  }

  /** Apply accumulated gradients to weights/biases and zero the accumulator. */
  const applyGradients = (learningRate: number): void => {
    if (phenotype.synchronizeBackward != null) {
      try {
        applySynchronizedActions(
          phenotype.synchronizeBackward(weightGradients, learningRate)
        )
      } catch (error) {
        weightGradients.fill(0)
        throw error
      }
    } else {
      for (let i = 0; i < actionCount; i++) {
        const grad = weightGradients[i] as number
        if (grad === 0) continue
        if (actionTypes[i] === ACTIVATION_ACTION) {
          if (trainableBiases && trainableActionBiases[i] === 1) {
            actionBiases[i] = (actionBiases[i] as number) - learningRate * grad
          }
        } else {
          actionWeights[i] = (actionWeights[i] as number) - learningRate * grad
        }
      }
    }
    weightGradients.fill(0)
  }

  const zeroGradients = (): void => {
    weightGradients.fill(0)
  }

  /** Compute gradients and ADD to accumulator without updating weights. */
  const accumulateBackward = (outputErrors: Float64Array): void => {
    computeGradients(outputErrors)
  }

  /**
   * Standard backward. Direct phenotypes update local parameters. Indirect
   * phenotypes update their generators and return exactly regenerated
   * substrate parameters through synchronizeBackward.
   */
  const backward = (outputErrors: Float64Array, learningRate: number): void => {
    weightGradients.fill(0)
    computeGradients(outputErrors)

    if (phenotype.synchronizeBackward != null) {
      try {
        applySynchronizedActions(
          phenotype.synchronizeBackward(weightGradients, learningRate)
        )
      } catch (error) {
        weightGradients.fill(0)
        throw error
      }
    } else {
      for (let i = 0; i < actionCount; i++) {
        const grad = weightGradients[i] as number
        if (grad === 0) continue
        if (actionTypes[i] === ACTIVATION_ACTION) {
          if (trainableBiases && trainableActionBiases[i] === 1) {
            actionBiases[i] = (actionBiases[i] as number) - learningRate * grad
          }
        } else {
          actionWeights[i] = (actionWeights[i] as number) - learningRate * grad
        }
      }

      // Legacy direct chaining observes gradients after the local update.
      phenotype.chainBackward?.(weightGradients, learningRate)
    }
  }

  const getRawUpdatedActions = (): PhenotypeAction[] => {
    const actions: PhenotypeAction[] = new Array(actionCount)
    for (let i = 0; i < actionCount; i++) {
      const original = phenotype.actions[i]
      if (original == null) {
        continue
      }
      if (actionTypes[i] === ACTIVATION_ACTION) {
        actions[i] = [
          PhenotypeActionType.Activation,
          original[1],
          actionBiases[i] as number,
          original[3] as Activation,
        ]
      } else {
        actions[i] = [
          PhenotypeActionType.Link,
          original[1],
          original[2] as number,
          actionWeights[i] as number,
        ]
      }
    }
    return actions
  }

  const getUpdatedActions = (): WritebackPayload => {
    const trainedActions = getRawUpdatedActions()
    if (phenotype.transformWriteback != null) {
      const transformed = phenotype.transformWriteback(trainedActions)
      if (transformed != null) return transformed
    }
    return { actions: trainedActions }
  }

  const getWeightGradients = (): Float64Array => weightGradients

  const getOwnedGradients = () => {
    if (phenotype.parameterOwnership.kind !== 'direct') {
      throw new Error(
        'Indirect substrate gradients must be reduced by their ownership adapter'
      )
    }
    return ownedGradientsFromActions(
      phenotype.actions,
      weightGradients,
      phenotype.parameterOwnership.ownerId,
      phenotype.parameterOwnership.parameterIds
    )
  }

  const directOwnership =
    phenotype.parameterOwnership.kind === 'direct'
      ? phenotype.parameterOwnership
      : undefined
  const indirectOwnership =
    phenotype.parameterOwnership.kind === 'indirect'
      ? phenotype.parameterOwnership
      : undefined
  const updateSource = directOwnership?.updateSource
  const getGenomeUpdate =
    indirectOwnership?.createGenomeUpdate != null
      ? indirectOwnership.createGenomeUpdate
      : updateSource != null && directOwnership != null
        ? () =>
            createDirectGenomeUpdate(
              {
                length: phenotype.length,
                inputs: phenotype.inputs,
                outputs: phenotype.outputs,
                actions: getRawUpdatedActions(),
              },
              updateSource.algorithm,
              updateSource.revision,
              directOwnership.ownerId,
              directOwnership.parameterIds
            )
        : indirectOwnership?.updateSource != null &&
            phenotype.coordinateMap?.cppnPhenotype != null
          ? () => {
              const cppnPhenotype = phenotype.coordinateMap?.cppnPhenotype
              if (cppnPhenotype == null) {
                throw new Error(
                  'Indirect genome update requires a CPPN phenotype'
                )
              }
              const cppnOwnership = cppnPhenotype.parameterOwnership
              if (cppnOwnership.kind !== 'direct') {
                throw new Error(
                  'Indirect CPPN must expose direct parameter IDs'
                )
              }
              const payload = getUpdatedActions()
              const source = indirectOwnership.updateSource
              if (source == null) {
                throw new Error(
                  'Indirect genome update requires a source revision'
                )
              }
              return createDirectGenomeUpdate(
                {
                  length: cppnPhenotype.length,
                  inputs: cppnPhenotype.inputs,
                  outputs: cppnPhenotype.outputs,
                  actions: payload.actions,
                },
                source.algorithm,
                source.revision,
                { kind: 'root-cppn' },
                cppnOwnership.parameterIds
              )
            }
          : undefined

  const forwardBatch = (batch: BatchInputs): BatchOutputs => {
    return batch.map((input) => forward(input))
  }

  const createSnapshot = () =>
    createStaticExecutorSnapshot(
      Float64Array.from(actionWeights),
      Float64Array.from(actionBiases)
    )

  const createParameterSnapshot = (): TrainableParameterSnapshot => ({
    weights: Float64Array.from(actionWeights),
    biases: Float64Array.from(actionBiases),
  })

  const restoreParameterSnapshot = (
    snapshot: TrainableParameterSnapshot
  ): void => {
    if (
      snapshot.weights.length !== actionWeights.length ||
      snapshot.biases.length !== actionBiases.length
    ) {
      throw new Error('Trainable parameter snapshot shape does not match')
    }
    actionWeights.set(snapshot.weights)
    actionBiases.set(snapshot.biases)
    weightGradients.fill(0)
  }

  return {
    forward,
    forwardInPlace,
    forwardBatch,
    backward,
    accumulateBackward,
    applyGradients,
    zeroGradients,
    getUpdatedActions,
    getWeightGradients,
    getOwnedGradients,
    ...(getGenomeUpdate == null ? {} : { getGenomeUpdate }),
    createSnapshot,
    createParameterSnapshot,
    restoreParameterSnapshot,
  }
}
