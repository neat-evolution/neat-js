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
} from './Executor.ts'
import type { ExecutorFactory } from './ExecutorFactory.ts'
import { groupLinks, type Step } from './groupLinks.ts'
import { packPhenotype } from './PackedPhenotype.ts'
import { createSoftmaxGroups, normalizeSoftmaxGroups } from './softmaxGroups.ts'
import { toActivationFunction } from './toActivationFunction.ts'

/** Far above any useful signal, but small enough that its square is still a finite number. */
const SIGNAL_LIMIT = 1e100

const limitSignal = (value: number): number =>
  Math.max(-SIGNAL_LIMIT, Math.min(SIGNAL_LIMIT, value))

export const createExecutor: ExecutorFactory = (
  phenotype: Phenotype
): StaticExecutor => {
  const { steps, from, weights, inputBias, outputActivations } =
    groupLinks(phenotype)
  const softmaxGroups = createSoftmaxGroups(phenotype, outputActivations)
  const values = new Float64Array(phenotype.length)
  const recurrentLinks = phenotype.recurrentLinks
  const hasRecurrent = recurrentLinks !== undefined && recurrentLinks.length > 0
  const prevValues = hasRecurrent
    ? new Float64Array(phenotype.length)
    : undefined
  const recurrentFrom = hasRecurrent
    ? new Int32Array(recurrentLinks.length)
    : undefined
  const recurrentTo = hasRecurrent
    ? new Int32Array(recurrentLinks.length)
    : undefined
  const recurrentWeights = hasRecurrent
    ? new Float64Array(recurrentLinks.length)
    : undefined
  if (
    hasRecurrent &&
    recurrentFrom !== undefined &&
    recurrentTo !== undefined &&
    recurrentWeights !== undefined
  ) {
    for (let i = 0; i < recurrentLinks.length; i++) {
      const link = recurrentLinks[i]
      if (link !== undefined) {
        recurrentFrom[i] = link[0]
        recurrentTo[i] = link[1]
        recurrentWeights[i] = link[2]
      }
    }
  }
  const { inputs: inputOrder, outputs: outputNodes } = phenotype
  const inputsCount = inputOrder.length
  const outputsCount = outputNodes.length

  /** Computes the value of every node. */
  const run = (inputs: Inputs): void => {
    values.fill(0)
    for (let i = 0; i < inputsCount; i++) {
      values[i] =
        (inputs[inputOrder[i] as number] ?? 0) + (inputBias[i] as number)
    }

    if (
      prevValues !== undefined &&
      recurrentFrom !== undefined &&
      recurrentTo !== undefined &&
      recurrentWeights !== undefined
    ) {
      for (let i = 0; i < recurrentFrom.length; i++) {
        const to = recurrentTo[i] as number
        values[to] =
          (values[to] as number) +
          (prevValues[recurrentFrom[i] as number] as number) *
            (recurrentWeights[i] as number)
      }
    }

    // The typed arrays hold numbers, and the phenotype builder ensures that all indices exist.
    for (let i = 0; i < steps.length; i++) {
      const { node, start, end, bias, activate } = steps[i] as Step
      let sum = values[node] as number
      for (let link = start; link < end; link++) {
        sum +=
          (values[from[link] as number] as number) * (weights[link] as number)
      }
      values[node] = activate(sum + bias)
    }

    if (prevValues !== undefined) {
      prevValues.set(values)
    }
  }

  /**
   * Repeats a forward pass with a limit on every signal, and writes the inputs of the softmax
   * groups. Huge weights can take one signal to Infinity and another to -Infinity, and their sum is
   * not a number. With the limit, equal signals cancel out and the strongest still decide. NaN in
   * the inputs stays NaN.
   */
  const recoverLogits = (inputs: Inputs, output: Float64Array): void => {
    values.fill(0)
    for (let i = 0; i < inputsCount; i++) {
      values[i] = inputs[inputOrder[i] as number] ?? 0
    }
    if (
      prevValues !== undefined &&
      recurrentFrom !== undefined &&
      recurrentTo !== undefined &&
      recurrentWeights !== undefined
    ) {
      for (let i = 0; i < recurrentFrom.length; i++) {
        const to = recurrentTo[i] as number
        const signal = limitSignal(
          prevValues[recurrentFrom[i] as number] as number
        )
        const weight = limitSignal(recurrentWeights[i] as number)
        values[to] = (values[to] as number) + limitSignal(signal * weight)
      }
    }
    for (const action of phenotype.actions) {
      const node = action[1]
      const signal = limitSignal(values[node] as number)
      if (action[0] === PhenotypeActionType.Link) {
        const [, , to, weight] = action
        values[to] =
          (values[to] as number) + limitSignal(signal * limitSignal(weight))
      } else {
        const [, , bias, activation] = action
        const sum = limitSignal(signal + limitSignal(bias))
        values[node] = limitSignal(toActivationFunction(activation)(sum))
      }
    }
    for (const { start, end } of softmaxGroups) {
      for (let i = start; i < end; i++) {
        output[i] = values[outputNodes[i] as number] as number
      }
    }
  }

  const writeOutputs = (inputs: Inputs, output: Float64Array): Float64Array => {
    let overflowed = false
    for (let i = 0; i < outputsCount; i++) {
      const node = outputNodes[i]
      if (node !== undefined) {
        const value = values[node] as number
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

  const forwardInto = (inputs: Inputs, output: Float64Array): Float64Array => {
    run(inputs)
    return writeOutputs(inputs, output)
  }

  const forward = (inputs: Inputs): Outputs => {
    // The new array comes after the run: the other way around was often slower in V8.
    run(inputs)
    return writeOutputs(inputs, new Float64Array(outputsCount))
  }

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

  const forwardBatchFlat = (
    inputsFlat: Float64Array,
    count: number,
    outputsFlat?: Float64Array
  ): Float64Array => {
    const out = outputsFlat ?? new Float64Array(count * outputsCount)
    const sampleOut = new Float64Array(outputsCount)
    for (let sample = 0; sample < count; sample++) {
      const inBase = sample * inputsCount
      const sampleIn = inputsFlat.subarray(inBase, inBase + inputsCount)
      forwardInto(sampleIn, sampleOut)
      out.set(sampleOut, sample * outputsCount)
    }
    return out
  }

  const reset = (): void => {
    if (prevValues !== undefined) {
      prevValues.fill(0)
    }
  }

  const packedPhenotype = packPhenotype(phenotype)

  return {
    packedPhenotype,
    forward,
    forwardInto,
    forwardBatch,
    forwardBatchFlat,
    reset,
  }
}
