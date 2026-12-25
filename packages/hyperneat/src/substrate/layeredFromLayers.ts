import type { Point } from '../Point.ts'
import type { Substrate } from '../Substrate.ts'

import { createLayeredSubstrateFromLayers } from './createSubstrate.ts'

export const layeredFromLayers = (
  inputs: Point[],
  hiddenLayers: Point[][],
  outputs: Point[],
  r: number
): Substrate => {
  const layers = [[...inputs], ...hiddenLayers, [...outputs]]
  return createLayeredSubstrateFromLayers(layers, r)
}
