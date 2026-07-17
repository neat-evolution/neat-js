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
} from './Executor.js'
import type { ExecutorFactory } from './ExecutorFactory.js'
import { createSoftmaxGroups, normalizeSoftmaxGroups } from './softmaxGroups.js'
import {
  type ActivationFunction,
  toActivationFunction,
} from './toActivationFunction.js'

const LINK_ACTION = 0
const ACTIVATION_ACTION = 1

export const createExecutor: ExecutorFactory = (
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

  const forwardInto = (inputs: Inputs, output: Float64Array): Float64Array => {
    if (output.length < outputsCount) {
      throw new Error(
        `Output buffer length ${output.length} is smaller than ${outputsCount}`
      )
    }
    values.fill(0)

    const inputsMap = phenotype.inputs
    for (let i = 0; i < inputsCount; i++) {
      const inputIndex = inputsMap[i]
      if (inputIndex !== undefined) {
        values[i] = inputs[inputIndex] ?? 0
      }
    }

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

    output.fill(0)
    for (let i = 0; i < outputsCount; i++) {
      const o = phenotypeOutputs[i]
      if (o !== undefined) {
        const value = values[o] as number
        output[i] =
          outputActivations[i] === Activation.Softmax || Number.isFinite(value)
            ? value
            : 0
      }
    }

    normalizeSoftmaxGroups(output, softmaxGroups)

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
