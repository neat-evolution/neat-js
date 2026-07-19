import {
  Activation,
  createDirectGenomeUpdate,
  genomeUpdateIdentity,
  normalizeOwnedGradients,
  type OwnedGradient,
  type OwnedParameterValue,
  ownedGradientsFromActions,
  ownedParameterContentSignature,
  ownedParameterKey,
  ownedParameterValuesFromActions,
  type ParameterId,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  parameterOwnerKey,
} from '@neat-evolution/core'
import { createExecutor } from '../../createExecutor.js'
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
  BatchOutputGradient,
  TrainableExecutor,
  TrainableParameterSnapshot,
} from './TrainableExecutor.js'
import type { ActivationDerivative } from './toActivationDerivative.js'
import { toActivationDerivative } from './toActivationDerivative.js'

const LINK_ACTION = 0
const ACTIVATION_ACTION = 1
const MAX_FINITE = Number.MAX_VALUE

function saturatingProduct(left: number, right: number): number {
  const result = left * right
  if (Number.isFinite(result)) return result
  if (left === 0 || right === 0) return 0
  return Math.sign(left) === Math.sign(right) ? MAX_FINITE : -MAX_FINITE
}

function saturatingSum(left: number, right: number): number {
  const result = left + right
  if (Number.isFinite(result)) return result
  return result > 0 ? MAX_FINITE : -MAX_FINITE
}

function updateSoftmaxLogProbabilities(
  values: Float64Array,
  groups: readonly { start: number; end: number }[],
  output: Float64Array
): void {
  output.fill(Number.NaN)
  for (const group of groups) {
    let maximum = Number.NEGATIVE_INFINITY
    for (let index = group.start; index < group.end; index++) {
      maximum = Math.max(maximum, values[index] as number)
    }
    let exponentialSum = 0
    for (let index = group.start; index < group.end; index++) {
      exponentialSum += Math.exp((values[index] as number) - maximum)
    }
    const logNormalizer = maximum + Math.log(exponentialSum)
    for (let index = group.start; index < group.end; index++) {
      output[index] = (values[index] as number) - logNormalizer
    }
  }
}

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
    phenotype.parameterOwnership.adapter == null
  ) {
    throw new Error(
      'Indirect parameter ownership requires a transactional parameter adapter'
    )
  }
  const indirectAdapter =
    phenotype.parameterOwnership.kind === 'indirect'
      ? phenotype.parameterOwnership.adapter
      : undefined
  let redevelopedCandidate:
    | ReturnType<TrainableExecutor['createRedevelopedCandidate']>
    | undefined
  let fullRedevelopmentTimeMs = 0
  let redevelopedNodeCount: number | undefined
  let redevelopedActionCount: number | undefined
  const fixedStructure = describePhenotypeStructure(phenotype)
  const fixedOwnershipManifest =
    indirectAdapter == null
      ? undefined
      : describeOwnedParameterManifest(indirectAdapter.getOwnedParameters())
  let redevelopedOwnershipManifest: OwnedParameterManifest | undefined
  let redevelopedStructure:
    | ReturnType<typeof describePhenotypeStructure>
    | undefined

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
  let reducedIndirectGradients: OwnedGradient[] | undefined

  // Per-node state for forward/backward passes
  const preActivation = new Float64Array(nodeCount)
  const postActivation = new Float64Array(nodeCount)
  const errors = new Float64Array(nodeCount)
  const softmaxProbs = new Float64Array(outputsCount)
  const softmaxLogProbabilities = new Float64Array(outputsCount)

  const forwardInto = (
    inputs: number[] | Float64Array,
    output: Float64Array
  ): Float64Array => {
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
        preActivation[to] = saturatingSum(
          preActivation[to] as number,
          saturatingProduct(postActivation[from] as number, weight)
        )
      } else {
        const node = actionNodeOrFrom[i] as number
        const fn = activationFns[i] as ActivationFunction
        const bias = actionBiases[i] as number
        const z = saturatingSum(preActivation[node] as number, bias)
        preActivation[node] = z
        postActivation[node] = fn(z)
      }
    }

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

    updateSoftmaxLogProbabilities(
      output,
      softmaxGroups,
      softmaxLogProbabilities
    )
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

  const forward = (inputs: number[] | Float64Array): Float64Array =>
    forwardInto(inputs, new Float64Array(outputsCount))

  const forwardWithSoftmaxContext = (inputs: number[] | Float64Array) => ({
    output: forward(inputs),
    logProbabilities: Float64Array.from(softmaxLogProbabilities),
  })

  /**
   * Run the forward pass to populate internal state (preActivation, postActivation)
   * without allocating an output array. Used by generator adapters where only the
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
        preActivation[to] = saturatingSum(
          preActivation[to] as number,
          saturatingProduct(postActivation[from] as number, weight)
        )
      } else {
        const node = actionNodeOrFrom[i] as number
        const fn = activationFns[i] as ActivationFunction
        const bias = actionBiases[i] as number
        const z = saturatingSum(preActivation[node] as number, bias)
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
    updateSoftmaxLogProbabilities(
      softmaxProbs,
      softmaxGroups,
      softmaxLogProbabilities
    )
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
          snapshotPreActivation[to] = saturatingSum(
            snapshotPreActivation[to] as number,
            saturatingProduct(snapshotPostActivation[from] as number, weight)
          )
        } else {
          const node = actionNodeOrFrom[i] as number
          const fn = activationFns[i] as ActivationFunction
          const bias = snapshotBiases[i] as number
          const z = saturatingSum(snapshotPreActivation[node] as number, bias)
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
  const computeGradients = (
    outputErrors: Float64Array,
    softmaxErrorsAreLogits = false
  ): void => {
    reducedIndirectGradients = undefined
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
    if (!softmaxErrorsAreLogits) {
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
    }

    // Walk actions in reverse topological order — accumulate gradients
    for (let i = actionCount - 1; i >= 0; i--) {
      if (actionTypes[i] === ACTIVATION_ACTION) {
        const node = actionNodeOrFrom[i] as number
        const dfn = derivativeFns[i] as ActivationDerivative
        const z = preActivation[node] as number
        const a = postActivation[node] as number
        const preError = saturatingProduct(errors[node] as number, dfn(z, a))
        errors[node] = preError
        if (trainableBiases && trainableActionBiases[i] === 1) {
          weightGradients[i] = saturatingSum(
            weightGradients[i] as number,
            preError
          )
        }
      } else {
        const from = actionNodeOrFrom[i] as number
        const to = actionTo[i] as number
        const weight = actionWeights[i] as number
        const errorTo = errors[to] as number
        const weightGrad = saturatingProduct(
          errorTo,
          postActivation[from] as number
        )
        weightGradients[i] = saturatingSum(
          weightGradients[i] as number,
          weightGrad
        )
        errors[from] = saturatingSum(
          errors[from] as number,
          saturatingProduct(errorTo, weight)
        )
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

  const directOwnership =
    phenotype.parameterOwnership.kind === 'direct'
      ? phenotype.parameterOwnership
      : undefined
  const directActionIndexByParameter = new Map<string, number>()
  const directExecutorParameterIds =
    directOwnership == null
      ? undefined
      : new Array<ParameterId | undefined>(actionCount)
  if (directOwnership != null) {
    for (let index = 0; index < actionCount; index++) {
      const action = phenotype.actions[index]
      if (action == null) continue
      const configuredParameterId = directOwnership.parameterIds?.[index]
      if (
        directOwnership.parameterIds != null &&
        configuredParameterId == null
      ) {
        continue
      }
      const immutableActivation =
        actionTypes[index] === ACTIVATION_ACTION &&
        (!trainableBiases || trainableActionBiases[index] !== 1)
      if (immutableActivation) {
        if (configuredParameterId != null) {
          throw new Error(
            `Immutable activation at index ${index} cannot advertise a parameter ID`
          )
        }
        continue
      }
      const parameterId: ParameterId =
        configuredParameterId ??
        (action[0] === PhenotypeActionType.Link
          ? {
              kind: 'link-weight',
              fromNodeKey: action[1],
              toNodeKey: action[2],
            }
          : { kind: 'node-bias', nodeKey: action[1] })
      const key = ownedParameterKey(directOwnership.ownerId, parameterId)
      if (directActionIndexByParameter.has(key)) {
        throw new Error(`Duplicate executable parameter ${key}`)
      }
      directActionIndexByParameter.set(key, index)
      if (directExecutorParameterIds != null) {
        directExecutorParameterIds[index] = parameterId
      }
    }
  }

  const applyDirectOwnedGradients = (
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): void => {
    const normalized = normalizeOwnedGradients(gradients)
    const actionIndices = new Int32Array(normalized.length)
    for (let index = 0; index < normalized.length; index++) {
      const gradient = normalized[index]
      if (gradient == null) continue
      const key = ownedParameterKey(gradient.ownerId, gradient.parameterId)
      const actionIndex = directActionIndexByParameter.get(key)
      if (actionIndex == null) {
        throw new Error(`Unknown executable parameter ${key}`)
      }
      actionIndices[index] = actionIndex
    }
    for (let index = 0; index < normalized.length; index++) {
      const gradient = normalized[index]
      if (gradient == null) continue
      const actionIndex = actionIndices[index] as number
      if (gradient.value === 0) continue
      if (actionTypes[actionIndex] === ACTIVATION_ACTION) {
        actionBiases[actionIndex] =
          (actionBiases[actionIndex] as number) - learningRate * gradient.value
      } else {
        actionWeights[actionIndex] =
          (actionWeights[actionIndex] as number) - learningRate * gradient.value
      }
    }
  }

  const reduceIndirectGradients = (): OwnedGradient[] => {
    if (indirectAdapter == null) {
      throw new Error('Expected an indirect parameter adapter')
    }
    reducedIndirectGradients ??=
      indirectAdapter.reduceGradients(weightGradients)
    return reducedIndirectGradients
  }

  const assertLearningOpen = (): void => {
    if (redevelopedCandidate != null) {
      throw new Error('Cannot update an executor after candidate redevelopment')
    }
  }

  const applyOwnedGradients = (
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): void => {
    assertLearningOpen()
    if (!Number.isFinite(learningRate)) {
      throw new Error('Learning rate must be finite')
    }
    if (indirectAdapter != null) {
      applySynchronizedActions(
        indirectAdapter.applyOwnedGradients(gradients, learningRate)
      )
      return
    }
    if (directOwnership == null) {
      throw new Error('Trainable executor is missing parameter ownership')
    }
    applyDirectOwnedGradients(gradients, learningRate)
  }

  /** Apply accumulated gradients to weights/biases and zero the accumulator. */
  const applyGradients = (learningRate: number): void => {
    assertLearningOpen()
    if (!Number.isFinite(learningRate)) {
      throw new Error('Learning rate must be finite')
    }
    if (indirectAdapter != null) {
      try {
        applyOwnedGradients(reduceIndirectGradients(), learningRate)
      } catch (error) {
        weightGradients.fill(0)
        reducedIndirectGradients = undefined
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
    reducedIndirectGradients = undefined
  }

  const zeroGradients = (): void => {
    weightGradients.fill(0)
    reducedIndirectGradients = undefined
  }

  /** Compute gradients and ADD to accumulator without updating weights. */
  const accumulateBackward = (outputErrors: Float64Array): void => {
    computeGradients(outputErrors)
  }

  const accumulateBackwardFromSoftmaxLogits = (
    outputErrors: Float64Array
  ): void => {
    computeGradients(outputErrors, true)
  }

  const batchOutput = new Float64Array(outputsCount)
  const batchOutputGradients = new Float64Array(outputsCount)
  const accumulateBatchGradients = (
    inputs: ReadonlyArray<number[] | Float64Array>,
    start: number,
    end: number,
    outputGradient: BatchOutputGradient
  ): number => {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      end > inputs.length
    ) {
      throw new RangeError('Batch gradient range is outside the input data')
    }
    let totalLoss = 0
    for (let sampleIndex = start; sampleIndex < end; sampleIndex++) {
      const input = inputs[sampleIndex]
      if (input == null) {
        throw new Error(`Batch gradient input ${sampleIndex} is missing`)
      }
      forwardInto(input, batchOutput)
      batchOutputGradients.fill(0)
      totalLoss += outputGradient(
        batchOutput,
        sampleIndex,
        batchOutputGradients
      )
      computeGradients(batchOutputGradients)
    }
    return totalLoss
  }

  /**
   * Standard backward. Direct phenotypes update local parameters. Indirect
   * phenotypes update their generators and return exactly regenerated
   * substrate parameters through their ownership adapter.
   */
  const backward = (outputErrors: Float64Array, learningRate: number): void => {
    assertLearningOpen()
    if (!Number.isFinite(learningRate)) {
      throw new Error('Learning rate must be finite')
    }
    weightGradients.fill(0)
    reducedIndirectGradients = undefined
    computeGradients(outputErrors)

    if (indirectAdapter != null) {
      try {
        applyOwnedGradients(reduceIndirectGradients(), learningRate)
      } catch (error) {
        weightGradients.fill(0)
        reducedIndirectGradients = undefined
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
  }

  const getParameterActions = (): PhenotypeAction[] => {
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

  const getWeightGradients = (): Float64Array => weightGradients

  const getOwnedParameters = () => {
    if (indirectAdapter != null) {
      return indirectAdapter.getOwnedParameters()
    }
    if (directOwnership != null) {
      return ownedParameterValuesFromActions(
        getParameterActions(),
        directOwnership.ownerId,
        directOwnership.parameterIds
      )
    }
    throw new Error('Trainable executor is missing parameter ownership')
  }
  const initialOwnedParameterContentSignature = ownedParameterContentSignature(
    getOwnedParameters()
  )
  const hasParameterChanges = (): boolean =>
    ownedParameterContentSignature(getOwnedParameters()) !==
    initialOwnedParameterContentSignature

  const getOwnedGradients = () => {
    if (indirectAdapter != null) {
      return reduceIndirectGradients()
    }
    if (phenotype.parameterOwnership.kind === 'direct') {
      return ownedGradientsFromActions(
        phenotype.actions,
        weightGradients,
        phenotype.parameterOwnership.ownerId,
        directExecutorParameterIds
      )
    }
    throw new Error('Trainable executor is missing parameter ownership')
  }

  const updateSource = directOwnership?.updateSource
  const directSourceParameterContentSignature =
    directOwnership == null
      ? undefined
      : ownedParameterContentSignature(
          ownedParameterValuesFromActions(
            phenotype.actions,
            directOwnership.ownerId,
            directOwnership.parameterIds
          )
        )
  const getGenomeUpdate =
    indirectAdapter != null
      ? () =>
          redevelopedCandidate?.update ?? indirectAdapter.createGenomeUpdate()
      : updateSource != null && directOwnership != null
        ? () =>
            createDirectGenomeUpdate(
              {
                length: phenotype.length,
                inputs: phenotype.inputs,
                outputs: phenotype.outputs,
                actions: getParameterActions(),
              },
              updateSource.algorithm,
              updateSource.revision,
              directOwnership.ownerId,
              directOwnership.parameterIds,
              directSourceParameterContentSignature
            )
        : undefined

  const forwardBatch = (batch: BatchInputs): BatchOutputs => {
    return batch.map((input) => forward(input))
  }

  const createSnapshot = () =>
    createStaticExecutorSnapshot(
      Float64Array.from(actionWeights),
      Float64Array.from(actionBiases)
    )

  const createRedevelopedCandidate = () => {
    if (redevelopedCandidate != null) return redevelopedCandidate
    const redevelopmentStartedAt = performance.now()
    const indirectDeveloped = indirectAdapter?.createRedevelopedPhenotype()
    const update = indirectDeveloped?.update ?? getGenomeUpdate?.()
    if (update == null) {
      throw new Error(
        'Candidate redevelopment requires a genome-backed trainable executor'
      )
    }
    const developed =
      indirectDeveloped != null
        ? indirectDeveloped
        : directOwnership?.adapter == null
          ? undefined
          : {
              phenotype:
                directOwnership.adapter.createRedevelopedPhenotype(update),
              update,
            }
    redevelopedNodeCount = developed?.phenotype.length ?? nodeCount
    redevelopedActionCount = developed?.phenotype.actions.length ?? actionCount
    redevelopedStructure = describePhenotypeStructure(
      developed?.phenotype ?? phenotype
    )
    const redevelopedOwnership = developed?.phenotype.parameterOwnership
    redevelopedOwnershipManifest =
      redevelopedOwnership?.kind === 'indirect' &&
      redevelopedOwnership.adapter != null
        ? describeOwnedParameterManifest(
            redevelopedOwnership.adapter.getOwnedParameters()
          )
        : undefined
    const candidateExecutor =
      developed == null ? createSnapshot() : createExecutor(developed.phenotype)
    fullRedevelopmentTimeMs = performance.now() - redevelopmentStartedAt
    redevelopedCandidate = {
      id: genomeUpdateIdentity(update),
      executor: candidateExecutor,
      update,
    }
    return redevelopedCandidate
  }

  const getDevelopmentMetrics = () => {
    const indirect = indirectAdapter?.getDevelopmentMetrics?.()
    return {
      generatorVersion: indirect?.generatorVersion ?? 0,
      materializedVersion: indirect?.materializedVersion ?? 0,
      initialMaterializationCount:
        indirect?.initialMaterializationCount ??
        (indirectAdapter == null ? 0 : 1),
      numericRefreshCount: indirect?.numericRefreshCount ?? 0,
      numericRefreshCacheHitCount: indirect?.numericRefreshCacheHitCount ?? 0,
      fullRedevelopmentCount:
        (indirectAdapter != null || directOwnership?.adapter != null) &&
        redevelopedCandidate != null
          ? 1
          : 0,
      zeroGradientUpdateCount: indirect?.zeroGradientUpdateCount ?? 0,
      zeroDisplacementUpdateCount: indirect?.zeroDisplacementUpdateCount ?? 0,
      numericRefreshTimeMs: indirect?.numericRefreshTimeMs ?? 0,
      fullRedevelopmentTimeMs,
      fixedNodeCount: nodeCount,
      fixedActionCount: actionCount,
      fixedLinkCount: fixedStructure.links.size,
      fixedLinkQueryCount: fixedStructure.linkQueryCount,
      fixedNodeQueryCount: fixedStructure.nodeQueryCount,
      ...(fixedOwnershipManifest == null
        ? {}
        : {
            fixedOwnerCount: fixedOwnershipManifest.owners.size,
            fixedOwnedParameterCount: fixedOwnershipManifest.parameters.size,
            activeOwnerCount: indirect?.activeOwnerCount ?? 0,
          }),
      ...(redevelopedNodeCount == null ? {} : { redevelopedNodeCount }),
      ...(redevelopedActionCount == null ? {} : { redevelopedActionCount }),
      ...(indirectAdapter == null
        ? {}
        : {
            fixedTopologyHash: fixedStructure.topologyHash,
            fixedQueryMapHash: fixedStructure.queryMapHash,
          }),
      ...(redevelopedStructure == null || indirectAdapter == null
        ? {}
        : {
            redevelopedTopologyHash: redevelopedStructure.topologyHash,
            redevelopedQueryMapHash: redevelopedStructure.queryMapHash,
            redevelopedLinkCount: redevelopedStructure.links.size,
            redevelopedLinkQueryCount: redevelopedStructure.linkQueryCount,
            redevelopedNodeQueryCount: redevelopedStructure.nodeQueryCount,
            ...(fixedOwnershipManifest == null ||
            redevelopedOwnershipManifest == null
              ? {}
              : {
                  redevelopedOwnerCount:
                    redevelopedOwnershipManifest.owners.size,
                  redevelopedOwnedParameterCount:
                    redevelopedOwnershipManifest.parameters.size,
                  addedOwnerCount: differenceCount(
                    redevelopedOwnershipManifest.owners,
                    fixedOwnershipManifest.owners
                  ),
                  removedOwnerCount: differenceCount(
                    fixedOwnershipManifest.owners,
                    redevelopedOwnershipManifest.owners
                  ),
                  addedOwnedParameterCount: differenceCount(
                    redevelopedOwnershipManifest.parameters,
                    fixedOwnershipManifest.parameters
                  ),
                  removedOwnedParameterCount: differenceCount(
                    fixedOwnershipManifest.parameters,
                    redevelopedOwnershipManifest.parameters
                  ),
                }),
            addedNodeCount: differenceCount(
              redevelopedStructure.nodes,
              fixedStructure.nodes
            ),
            removedNodeCount: differenceCount(
              fixedStructure.nodes,
              redevelopedStructure.nodes
            ),
            addedLinkCount: differenceCount(
              redevelopedStructure.links,
              fixedStructure.links
            ),
            removedLinkCount: differenceCount(
              fixedStructure.links,
              redevelopedStructure.links
            ),
            expressionFlipCount:
              differenceCount(
                redevelopedStructure.links,
                fixedStructure.links
              ) +
              differenceCount(fixedStructure.links, redevelopedStructure.links),
          }),
    }
  }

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
    forwardWithSoftmaxContext,
    forwardInto,
    forwardInPlace,
    forwardBatch,
    backward,
    accumulateBackward,
    accumulateBackwardFromSoftmaxLogits,
    accumulateBatchGradients,
    applyGradients,
    zeroGradients,
    getParameterActions,
    getWeightGradients,
    getOwnedParameters,
    getOwnedGradients,
    applyOwnedGradients,
    ...(getGenomeUpdate == null ? {} : { getGenomeUpdate }),
    hasParameterChanges,
    createSnapshot,
    createRedevelopedCandidate,
    getDevelopmentMetrics,
    createParameterSnapshot,
    restoreParameterSnapshot,
  }
}

interface PhenotypeStructure {
  topologyHash: string
  queryMapHash: string
  nodes: ReadonlySet<string>
  links: ReadonlySet<string>
  linkQueryCount: number
  nodeQueryCount: number
}

interface OwnedParameterManifest {
  owners: ReadonlySet<string>
  parameters: ReadonlySet<string>
}

function describeOwnedParameterManifest(
  values: readonly OwnedParameterValue[]
): OwnedParameterManifest {
  const owners = new Set<string>()
  const parameters = new Set<string>()
  for (const value of values) {
    const owner = parameterOwnerKey(value.ownerId)
    const parameter = ownedParameterKey(value.ownerId, value.parameterId)
    if (parameters.has(parameter)) {
      throw new Error(`Duplicate owned parameter ${parameter}`)
    }
    owners.add(owner)
    parameters.add(parameter)
  }
  return { owners, parameters }
}

function describePhenotypeStructure(phenotype: Phenotype): PhenotypeStructure {
  const nodes = new Set<string>()
  const links = new Set<string>()
  const topologyParts: string[] = [
    `length:${phenotype.length}`,
    `inputs:${phenotype.inputs.join(',')}`,
    `outputs:${phenotype.outputs.join(',')}`,
  ]
  for (const action of phenotype.actions) {
    if (action[0] === PhenotypeActionType.Link) {
      const identity = `${action[1]}>${action[2]}`
      links.add(identity)
      topologyParts.push(`link:${identity}`)
    } else {
      const identity = `${action[1]}`
      nodes.add(identity)
      topologyParts.push(`node:${identity}:${action[3]}`)
    }
  }
  const coordinateMap = phenotype.coordinateMap
  const queryParts: string[] = []
  if (coordinateMap != null) {
    for (const coord of coordinateMap.linkCoords) {
      queryParts.push(
        `link:${coord.actionIndex}:${coord.x0}:${coord.y0}:${coord.x1}:${coord.y1}`
      )
    }
    for (const coord of coordinateMap.nodeCoords) {
      queryParts.push(`node:${coord.actionIndex}:${coord.x}:${coord.y}`)
    }
  }
  return {
    topologyHash: hashParts(topologyParts),
    queryMapHash: hashParts(queryParts),
    nodes,
    links,
    linkQueryCount: coordinateMap?.linkCoords.length ?? 0,
    nodeQueryCount: coordinateMap?.nodeCoords.length ?? 0,
  }
}

function differenceCount(
  left: ReadonlySet<string>,
  right: ReadonlySet<string>
): number {
  let count = 0
  for (const value of left) {
    if (!right.has(value)) count++
  }
  return count
}

function hashParts(parts: readonly string[]): string {
  let hash = 0x811c9dc5
  for (const part of parts) {
    for (let index = 0; index < part.length; index++) {
      hash ^= part.charCodeAt(index)
      hash = Math.imul(hash, 0x01000193)
    }
    hash ^= 0xff
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
