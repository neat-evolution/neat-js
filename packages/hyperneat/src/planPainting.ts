import { Activation, resolveOutputActivation } from '@neat-evolution/core'

import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'
import type { Substrate } from './Substrate.ts'
import { getLayerPairs } from './substrate/createSubstrate.ts'
import { load } from './substrate/load.ts'
import {
  isSubstrateLinkAction,
  type SubstrateLinkAction,
} from './SubstrateAction.ts'

/** The most links that are painted at once. It keeps the memory small for large layers. */
export const BATCH_SIZE = 1024

/** What a painter needs to know about some links that the same output of the CPPN paints. */
export interface Painting {
  output: number
  size: number
  /** One array for each input of the CPPN, with a value for each link. */
  inputs: Float64Array[]
}

/** The same, with the nodes that each link joins. */
export interface Batch extends Painting {
  from: Int32Array
  to: Int32Array
}

export interface LinkBatch extends Batch {
  /** How many nodes the network activates before it uses these links. */
  nodesBefore: number
}

/** What the networks of a run have in common. */
export interface PaintingPlan {
  substrate: Substrate
  /** The activation of each node. */
  activations: Activation[]
  biases: Batch[]
  links: LinkBatch[]
  /** Output index of the LEO node when `useLeo` is `true`, otherwise `undefined`. */
  leoOutput: number | undefined
}

const plans = new WeakMap<HyperNEATGenomeOptions, PaintingPlan>()

/** The genomes of a run share their options, so this makes the plan only once. */
export const getPaintingPlan = (
  options: HyperNEATGenomeOptions
): PaintingPlan => {
  let plan = plans.get(options)
  if (plan === undefined) {
    plan = planPainting(options)
    plans.set(options, plan)
  }
  return plan
}

const planPainting = (options: HyperNEATGenomeOptions): PaintingPlan => {
  const { initConfig, hiddenActivation, outputActivation } = options
  if (initConfig == null) {
    throw new Error('initConfig is required')
  }
  const substrate = load(initConfig.inputs, initConfig.outputs, options)
  const { inputs, outputs, length } = substrate

  const activations = new Array<Activation>(length).fill(hiddenActivation)
  for (const node of inputs) activations[node] = Activation.None
  for (const [i, node] of outputs.entries()) {
    activations[node] = resolveOutputActivation(outputActivation, i)
  }

  const links: LinkBatch[] = []
  const biasLinks: Ends[] = []
  let waiting: SubstrateLinkAction[] = []
  let nodesBefore = 0
  const endBatch = () => {
    const [first] = waiting
    if (first === undefined) return
    links.push({ ...createBatch(first.pair, waiting), nodesBefore })
    waiting = []
  }
  for (const action of substrate.actions) {
    if (isSubstrateLinkAction(action)) {
      const isFull = waiting.length === BATCH_SIZE
      if (isFull || action.pair !== waiting[0]?.pair) endBatch()
      waiting.push(action)
    } else {
      endBatch()
      nodesBefore++
      const { node, x, y } = action
      // The bias of a node is painted like a link to it from the middle.
      if (node >= inputs.length) {
        biasLinks.push({ from: 0, to: node, x0: 0, y0: 0, x1: x, y1: y })
      }
    }
  }
  endBatch()

  // The weights of the layers come first, then bias, and optionally LEO.
  const layerPairCount = getLayerPairs(
    (options.hiddenLayers ?? options.hiddenLayerSizes).length + 2
  ).length
  const biasOutput = layerPairCount
  const leoOutput = options.useLeo ? layerPairCount + 1 : undefined
  const biases: Batch[] = []
  for (let i = 0; i < biasLinks.length; i += BATCH_SIZE) {
    biases.push(createBatch(biasOutput, biasLinks.slice(i, i + BATCH_SIZE)))
  }
  return { substrate, activations, biases, links, leoOutput }
}

type Ends = Pick<SubstrateLinkAction, 'from' | 'to' | 'x0' | 'y0' | 'x1' | 'y1'>

const createBatch = (output: number, links: Ends[]): Batch => {
  const read = (value: (link: Ends) => number) =>
    Float64Array.from(links, value)
  return {
    output,
    size: links.length,
    inputs: [
      read(({ x0 }) => x0),
      read(({ y0 }) => y0),
      read(({ x1 }) => x1),
      read(({ y1 }) => y1),
      read(({ x0, y0, x1, y1 }) => Math.hypot(x1 - x0, y1 - y0)),
    ],
    from: Int32Array.from(links, ({ from }) => from),
    to: Int32Array.from(links, ({ to }) => to),
  }
}
