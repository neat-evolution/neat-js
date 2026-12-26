import {
  type Activation,
  type Phenotype,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { identity } from '@neat-evolution/ml-core/activation'

import {
  type ActivationFunction,
  toActivationFunction,
} from './toActivationFunction.ts'

/** Adds up the links into a node and its bias, and activates the sum. */
export interface Step {
  node: number
  /** The links are the ones from `start` up to, but not including, `end`. */
  start: number
  end: number
  bias: number
  activate: ActivationFunction
}

export interface GroupedNetwork {
  steps: Step[]
  /** The node that each link comes from. The links into one node lie side by side. */
  from: Int32Array
  weights: Float64Array
  /** What to add to each input while reading it. */
  inputBias: Float64Array
  /** The activation of each output node that has one. */
  outputActivations: Activation[]
}

/** Changes nothing when added. Adding 0 would turn -0 into 0. */
const NO_BIAS = -0

// Four numbers for each node, side by side in one array: small arrays are slow to make.
const START = 0 // Its first link that is not in a step yet.
const END = 1 // Where its next link goes.
const STATE = 2
const OUTPUT = 3 // Its place among the outputs, counted from 1.
const SIZE = 4

const IDLE = 0
const WAITING = 1 // Links into the node wait for its step.
const READ = 2 // A waiting link reads the node, so its value must not change yet.
const UNUSED_INPUT = 3 // No action has used this input so far.

/**
 * Puts the links into each node side by side, so that a node is one short loop.
 *
 * A link waits until its target is activated. That gives the same result as adding it at once, as long
 * as nobody reads the target or changes the source in between. The algorithms sort their networks, so
 * for them that never happens. For any other order, the waiting links are added first. The links into a
 * node keep their order, because another order can change the last bit of the sum.
 */
export const groupLinks = (phenotype: Phenotype): GroupedNetwork => {
  const { actions, inputs, outputs, length } = phenotype
  const actionCount = actions.length

  const nodes = new Int32Array(length * SIZE)
  let linkCount = 0
  for (let i = 0; i < actionCount; i++) {
    const action = actions[i] as (typeof actions)[number]
    if (action[0] === PhenotypeActionType.Link) {
      const target = action[2] * SIZE
      nodes[target + END] = (nodes[target + END] as number) + 1
      linkCount++
    }
  }
  let nextStart = 0
  for (let node = 0; node < nodes.length; node += SIZE) {
    const count = nodes[node + END] as number
    nodes[node + START] = nextStart
    nodes[node + END] = nextStart
    nextStart += count
  }
  const inputBias = new Float64Array(inputs.length)
  for (let i = 0; i < inputs.length; i++) {
    inputBias[i] = NO_BIAS
    nodes[i * SIZE + STATE] = UNUSED_INPUT
  }
  for (let i = 0; i < outputs.length; i++) {
    nodes[(outputs[i] as number) * SIZE + OUTPUT] = i + 1
  }

  const steps: Step[] = []
  const from = new Int32Array(linkCount)
  const weights = new Float64Array(linkCount)
  const outputActivations = new Array<Activation>(outputs.length)
  let activation: Activation | undefined
  let activate = identity

  for (let i = 0; i < actionCount; i++) {
    const action = actions[i] as (typeof actions)[number]
    const node = action[1] * SIZE
    if (action[0] === PhenotypeActionType.Link) {
      const target = action[2] * SIZE
      if (nodes[node + STATE] === WAITING || nodes[target + STATE] === READ) {
        addWaitingLinks(nodes, steps)
      }
      const link = nodes[target + END] as number
      nodes[target + END] = link + 1
      from[link] = action[1]
      weights[link] = action[3]
      nodes[node + STATE] = READ
      nodes[target + STATE] = WAITING
      continue
    }

    if (action[3] !== activation) {
      activation = action[3]
      activate = toActivationFunction(activation)
    }
    const output = nodes[node + OUTPUT] as number
    if (output > 0) outputActivations[output - 1] = activation

    if (nodes[node + STATE] === UNUSED_INPUT && activate === identity) {
      // The network reads its inputs as they are, so this needs no step.
      inputBias[action[1]] = action[2]
      nodes[node + STATE] = IDLE
      continue
    }
    if (nodes[node + STATE] === READ) addWaitingLinks(nodes, steps)
    addStep(nodes, steps, node, action[2], activate)
  }
  addWaitingLinks(nodes, steps)

  return { steps, from, weights, inputBias, outputActivations }
}

const addStep = (
  nodes: Int32Array,
  steps: Step[],
  node: number,
  bias: number,
  activate: ActivationFunction
): void => {
  const end = nodes[node + END] as number
  const start = nodes[node + START] as number
  steps.push({ node: node / SIZE, start, end, bias, activate })
  nodes[node + START] = end
  nodes[node + STATE] = IDLE
}

/** Makes a step without an activation for each node that links wait for. */
const addWaitingLinks = (nodes: Int32Array, steps: Step[]): void => {
  for (let node = 0; node < nodes.length; node += SIZE) {
    const state = nodes[node + STATE]
    if (state === WAITING) addStep(nodes, steps, node, NO_BIAS, identity)
    if (state === READ) nodes[node + STATE] = IDLE
  }
}
