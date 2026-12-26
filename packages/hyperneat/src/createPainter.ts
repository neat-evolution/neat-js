import type { Phenotype } from '@neat-evolution/core'
import { groupLinks, type Step } from '@neat-evolution/executor'

import { BATCH_SIZE, type Painting } from './planPainting.ts'

/** Gives the weight of each link, for at most `BATCH_SIZE` of them. They are good until the next call. */
export type Painter = (painting: Painting) => Float64Array

// The signals of each node of the CPPN, one for each link. Every painting writes them anew.
const signals: Float64Array[] = []

const NOTHING = new Float64Array(BATCH_SIZE)

/**
 * Runs a CPPN for many links at once, with the same results as one by one.
 *
 * It takes each step for all links before the next step, and leaves out the steps that only other
 * outputs need.
 */
export const createPainter = (cppn: Phenotype): Painter => {
  const { steps, from, weights } = groupLinks(cppn)

  const findSteps = (output: number): Step[] => {
    const isNeeded = new Uint8Array(cppn.length)
    isNeeded[output] = 1
    const found: Step[] = []
    for (let i = steps.length - 1; i >= 0; i--) {
      const step = steps[i] as Step
      if (isNeeded[step.node] === 0) continue
      found.push(step)
      for (let link = step.start; link < step.end; link++) {
        isNeeded[from[link] as number] = 1
      }
    }
    return found.reverse()
  }
  const stepsOfOutputs = cppn.outputs.map(findSteps)

  return ({ output, inputs, size }) => {
    for (const [node, input] of inputs.entries()) signals[node] = input
    // The last step is the one of the output itself. Without a step, no link leads to it.
    let sums: Float64Array = NOTHING
    for (const step of stepsOfOutputs[output] ?? []) {
      const { node, start, end, bias, activate } = step
      sums = signals[node] ??= new Float64Array(BATCH_SIZE)
      sums.fill(0, 0, size)
      for (let link = start; link < end; link++) {
        const source = signals[from[link] as number] as Float64Array
        addSignals(sums, source, weights[link] as number, size)
      }
      for (let i = 0; i < size; i++) {
        sums[i] = activate((sums[i] as number) + bias)
      }
    }
    return sums
  }
}

const addSignals = (
  sums: Float64Array,
  source: Float64Array,
  weight: number,
  size: number
): void => {
  for (let i = 0; i < size; i++) {
    sums[i] = (sums[i] as number) + (source[i] as number) * weight
  }
}
