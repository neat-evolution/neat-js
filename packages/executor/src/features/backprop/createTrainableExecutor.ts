import {
  Activation,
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
import { OutputPool } from '../../OutputPool.js'
import {
  type ActivationFunction,
  toActivationFunction,
} from '../../toActivationFunction.js'

import type { TrainableExecutor } from './TrainableExecutor.js'
import type { ActivationDerivative } from './toActivationDerivative.js'
import { toActivationDerivative } from './toActivationDerivative.js'

const LINK_ACTION = 0
const ACTIVATION_ACTION = 1

export function createTrainableExecutor(
  phenotype: Phenotype
): TrainableExecutor {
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

  // Build softmax groups: contiguous ranges of outputs with Softmax activation
  const softmaxGroups: Array<{ start: number; end: number }> = []
  let groupStart = -1
  for (let i = 0; i < outputsCount; i++) {
    if (outputActivations[i] === Activation.Softmax) {
      if (groupStart === -1) {
        groupStart = i
      }
    } else {
      if (groupStart !== -1) {
        softmaxGroups.push({ start: groupStart, end: i })
        groupStart = -1
      }
    }
  }
  if (groupStart !== -1) {
    softmaxGroups.push({ start: groupStart, end: outputsCount })
  }

  // Whether to update biases during backward pass
  const trainableBiases = phenotype.trainableBiases !== false

  // Per-action gradient storage (populated during backward, read via getWeightGradients)
  const weightGradients = new Float64Array(actionCount)

  // Per-node state for forward/backward passes
  const preActivation = new Float64Array(nodeCount)
  const postActivation = new Float64Array(nodeCount)
  const errors = new Float64Array(nodeCount)
  const softmaxProbs = new Float64Array(outputsCount)
  const outputPool = new OutputPool(outputsCount)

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

    // Collect outputs into pooled array
    const output = outputPool.acquire()
    for (let i = 0; i < outputsCount; i++) {
      const o = phenotypeOutputs[i]
      if (o !== undefined) {
        const value = postActivation[o]
        output[i] = value !== undefined && Number.isFinite(value) ? value : 0
      } else {
        output[i] = 0
      }
    }

    // Normalize each softmax group independently
    for (const group of softmaxGroups) {
      let sum = 0
      for (let i = group.start; i < group.end; i++) {
        sum += output[i] as number
      }
      if (sum === 0) {
        continue
      }
      for (let i = group.start; i < group.end; i++) {
        output[i] = (output[i] as number) / sum
      }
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

    // Store softmax probabilities for backward Jacobian
    for (const group of softmaxGroups) {
      let sum = 0
      for (let i = group.start; i < group.end; i++) {
        const o = phenotypeOutputs[i]
        if (o !== undefined) {
          const value = postActivation[o]
          softmaxProbs[i] =
            value !== undefined && Number.isFinite(value) ? value : 0
        } else {
          softmaxProbs[i] = 0
        }
        sum += softmaxProbs[i] as number
      }
      if (sum === 0) continue
      for (let i = group.start; i < group.end; i++) {
        softmaxProbs[i] = (softmaxProbs[i] as number) / sum
      }
    }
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
          output[i] = value !== undefined && Number.isFinite(value) ? value : 0
        }
      }

      for (const group of softmaxGroups) {
        let sum = 0
        for (let i = group.start; i < group.end; i++) {
          sum += output[i] as number
        }
        if (sum === 0) {
          continue
        }
        for (let i = group.start; i < group.end; i++) {
          output[i] = (output[i] as number) / sum
        }
      }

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
      applySynchronizedActions(
        phenotype.synchronizeBackward(weightGradients, learningRate)
      )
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
      applySynchronizedActions(
        phenotype.synchronizeBackward(weightGradients, learningRate)
      )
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

  const forwardBatch = (batch: BatchInputs): BatchOutputs => {
    return batch.map((input) => forward(input))
  }

  const createSnapshot = () =>
    createStaticExecutorSnapshot(
      Float64Array.from(actionWeights),
      Float64Array.from(actionBiases)
    )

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
    createSnapshot,
  }
}
