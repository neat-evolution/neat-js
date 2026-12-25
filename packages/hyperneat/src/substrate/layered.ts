import type { HyperNEATGenomeOptions } from '../HyperNEATGenomeOptions.ts'
import type { Substrate } from '../Substrate.ts'

import { createLayeredSubstrateFromLayers } from './createSubstrate.ts'
import { horizontalRows } from './horizontalRows.ts'

export const layered = (
  layerSizes: number[],
  options: HyperNEATGenomeOptions
): Substrate => {
  const layers = horizontalRows(layerSizes, options.resolution)
  return createLayeredSubstrateFromLayers(layers, options.resolution)
}
