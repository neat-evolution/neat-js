import type { HyperNEATGenomeOptions } from '../HyperNEATGenomeOptions.ts'
import { POINT_SCALE } from '../Point.ts'
import type { Substrate } from '../Substrate.ts'

import { createSubstrate } from './createSubstrate.ts'
import { parseHiddenNodes } from './parseHiddenNodes.ts'
import { parseNodes } from './parseNodes.ts'

export const load = (
  inputs: number,
  outputs: number,
  options: HyperNEATGenomeOptions
): Substrate => {
  const inputLayer = parseNodes(options.inputConfig, POINT_SCALE, inputs, -1)
  const hiddenLayers = parseHiddenNodes(
    options.hiddenLayers,
    options.hiddenLayerSizes,
    POINT_SCALE
  )
  const outputLayer = parseNodes(options.outputConfig, POINT_SCALE, outputs, 1)

  return createSubstrate(
    [inputLayer, ...hiddenLayers, outputLayer],
    POINT_SCALE
  )
}
