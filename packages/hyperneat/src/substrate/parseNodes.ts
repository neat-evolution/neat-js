import type { IOConfig } from '../HyperNEATGenomeOptions.ts'
import type { Point } from '../Point.ts'

import { horizontalRow } from './horizontalRows.ts'

export const parseNodes = (
  conf: IOConfig,
  r: number,
  num: number,
  y: number
): Point[] => {
  if (conf === 'line') {
    return horizontalRow(num, Math.floor(r * y), r)
  }

  const points: Point[] = []
  for (const point of conf) {
    points.push([Math.floor(point[0] * r), Math.floor(point[1] * r)])
  }

  return points
}
