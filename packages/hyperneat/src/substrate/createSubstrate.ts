import type { Point } from '../Point.ts'
import type { Substrate } from '../Substrate.ts'
import {
  type SubstrateAction,
  SubstrateActionType,
} from '../SubstrateAction.ts'

/**
 * Which layers have links between them. Each pair has a weight output of its own in the CPPN, in this
 * order. Every layer leads to the next one, and with hidden layers the inputs also lead straight to
 * the outputs.
 */
export const getLayerPairs = (
  layerCount: number
): Array<[from: number, to: number]> => {
  const pairs: Array<[number, number]> = []
  for (let i = 0; i + 1 < layerCount; i++) pairs.push([i, i + 1])
  if (layerCount > 2) pairs.push([0, layerCount - 1])
  return pairs
}

/** Builds the network that the CPPN paints. The first layer has the inputs, the last the outputs. */
export const createSubstrate = (
  layers: Point[][],
  scale: number
): Substrate => {
  if (layers.length < 2) {
    throw new Error('at least input and output layers are required')
  }

  const offsets: number[] = []
  let length = 0
  for (const layer of layers) {
    offsets.push(length)
    length += layer.length
  }
  const indexesOf = (layer: number): number[] =>
    (layers[layer] ?? []).map((_, i) => (offsets[layer] ?? 0) + i)

  const pairs = getLayerPairs(layers.length)
  const actions: SubstrateAction[] = []
  for (const [i, layer] of layers.entries()) {
    for (const [j, [x, y]] of layer.entries()) {
      actions.push({
        type: SubstrateActionType.Activation,
        node: (offsets[i] ?? 0) + j,
        x: x / scale,
        y: y / scale,
      })
    }
    for (const [pair, [from, to]] of pairs.entries()) {
      if (from !== i) continue
      for (const [a, [x0, y0]] of layer.entries()) {
        for (const [b, [x1, y1]] of (layers[to] ?? []).entries()) {
          actions.push({
            type: SubstrateActionType.Link,
            from: (offsets[from] ?? 0) + a,
            to: (offsets[to] ?? 0) + b,
            pair,
            x0: x0 / scale,
            y0: y0 / scale,
            x1: x1 / scale,
            y1: y1 / scale,
          })
        }
      }
    }
  }

  return {
    length,
    inputs: indexesOf(0),
    outputs: indexesOf(layers.length - 1),
    actions,
  }
}
