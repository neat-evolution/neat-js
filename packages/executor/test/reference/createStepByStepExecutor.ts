// The executor as it was until version 0.4.2. It goes through the steps one by one, in their order.
// The tests compare the outputs of `createExecutor` with it, to the last bit.
import {
  Activation,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'

import type {
  BatchInputs,
  BatchOutputs,
  Inputs,
  Outputs,
  StaticExecutor,
} from '../../src/Executor.ts'
import type { ExecutorFactory } from '../../src/ExecutorFactory.ts'
import {
  createSoftmaxGroups,
  normalizeSoftmaxGroups,
} from '../../src/softmaxGroups.ts'
import {
  type ActivationFunction,
  toActivationFunction,
} from '../../src/toActivationFunction.ts'

const LINK_ACTION = 0
const ACTIVATION_ACTION = 1

/** Far above any useful signal, but small enough that its square is still a finite number. */
const SIGNAL_LIMIT = 1e100

const limitSignal = (value: number): number =>
  Math.max(-SIGNAL_LIMIT, Math.min(SIGNAL_LIMIT, value))

export const createStepByStepExecutor: ExecutorFactory = (
  phenotype: Phenotype
): StaticExecutor => {
  const values = new Float64Array(phenotype.length)
  const outputsCount = phenotype.outputs.length
  const inputsCount = phenotype.inputs.length
  const actionCount = phenotype.actions.length

  const actionTypes = new Uint8Array(actionCount)
  const actionNodeOrFrom = new Int32Array(actionCount)
  const actionTo = new Int32Array(actionCount)
  const actionValue = new Float64Array(actionCount)
  const activationFns: Array<ActivationFunction | undefined> = new Array(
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
      actionValue[i] = action[2]
      activationFns[i] = toActivationFunction(action[3])
      const outputIdx = outputIndexByNode.get(action[1])
      if (outputIdx !== undefined) {
        outputActivations[outputIdx] = action[3]
      }
    } else {
      actionTo[i] = action[2]
      actionValue[i] = action[3]
    }
  }

  const softmaxGroups = createSoftmaxGroups(phenotype, outputActivations)

  const loadInputs = (inputs: Inputs): void => {
    values.fill(0)

    const inputsMap = phenotype.inputs
    for (let i = 0; i < inputsCount; i++) {
      const inputIndex = inputsMap[i]
      if (inputIndex !== undefined) {
        values[i] = inputs[inputIndex] ?? 0
      }
    }
  }

  /**
   * Repeats a forward pass with a limit on every signal, and writes the inputs of the softmax
   * groups. Huge weights can take one signal to Infinity and another to -Infinity, and their sum is
   * not a number. With the limit, equal signals cancel out and the strongest still decide. NaN in
   * the inputs stays NaN.
   */
  const recoverLogits = (inputs: Inputs, output: Float64Array): void => {
    loadInputs(inputs)
    for (let i = 0; i < actionCount; i++) {
      const node = actionNodeOrFrom[i] as number
      const signal = limitSignal(values[node] as number)
      const value = limitSignal(actionValue[i] as number)
      if (actionTypes[i] === LINK_ACTION) {
        const to = actionTo[i] as number
        values[to] = (values[to] as number) + limitSignal(signal * value)
      } else {
        const fn = activationFns[i] as ActivationFunction
        values[node] = limitSignal(fn(limitSignal(signal + value)))
      }
    }
    for (const { start, end } of softmaxGroups) {
      for (let i = start; i < end; i++) {
        output[i] = values[phenotypeOutputs[i] as number] as number
      }
    }
  }

  const forwardInto = (inputs: Inputs, output: Float64Array): Float64Array => {
    loadInputs(inputs)

    // Forward pass — typed arrays guarantee numeric values for valid indices.
    // The phenotype builder ensures all indices are within bounds.
    for (let i = 0; i < actionCount; i++) {
      if (actionTypes[i] === LINK_ACTION) {
        const from = actionNodeOrFrom[i] as number
        const to = actionTo[i] as number
        values[to] =
          (values[to] as number) +
          (values[from] as number) * (actionValue[i] as number)
      } else {
        const fn = activationFns[i] as ActivationFunction
        const node = actionNodeOrFrom[i] as number
        values[node] = fn((values[node] as number) + (actionValue[i] as number))
      }
    }

    let overflowed = false
    for (let i = 0; i < outputsCount; i++) {
      const o = phenotypeOutputs[i]
      if (o !== undefined) {
        const value = values[o] as number
        output[i] =
          outputActivations[i] === Activation.Softmax || Number.isFinite(value)
            ? value
            : 0
        if (Number.isNaN(output[i])) overflowed = true
      } else {
        output[i] = 0
      }
    }

    if (softmaxGroups.length > 0) {
      if (overflowed) recoverLogits(inputs, output)
      normalizeSoftmaxGroups(output, softmaxGroups)
    }

    return output
  }

  const forward = (inputs: Inputs): Outputs =>
    forwardInto(inputs, new Float64Array(outputsCount))

  const forwardBatch = (batch: BatchInputs): BatchOutputs => {
    const outputs: BatchOutputs = new Array(batch.length)
    for (let i = 0; i < batch.length; i++) {
      const inputs = batch[i]
      if (inputs !== undefined) {
        outputs[i] = forward(inputs)
      }
    }
    return outputs
  }

  return {
    forward,
    forwardInto,
    forwardBatch,
  }
}
