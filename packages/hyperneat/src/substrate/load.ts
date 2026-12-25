import type { HyperNEATGenomeOptions } from '../HyperNEATGenomeOptions.ts'
import type { Substrate } from '../Substrate.ts'

import { layeredFromLayers } from './layeredFromLayers.ts'
import { parseHiddenNodes } from './parseHiddenNodes.ts'
import { parseNodes } from './parseNodes.ts'

export const load = (
  inputs: number,
  outputs: number,
  options: HyperNEATGenomeOptions
): Substrate => {
  const inputLayer = parseNodes(
    options.inputConfig,
    options.resolution,
    inputs,
    -1
  )
  const hiddenLayers = parseHiddenNodes(
    options.hiddenLayers,
    options.hiddenLayerSizes,
    options.resolution
  )
  const outputLayer = parseNodes(
    options.outputConfig,
    options.resolution,
    outputs,
    1
  )

  return layeredFromLayers(
    inputLayer,
    hiddenLayers,
    outputLayer,
    options.resolution
  )
}
