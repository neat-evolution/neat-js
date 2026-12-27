import { horizontalRow, type Point } from '@neat-evolution/hyperneat'

import type { IOConfig } from '../DESHyperNEATGenomeOptions.ts'

export const parseNodes = (
  conf: IOConfig,
  r: number,
  num: number
): Point[][] => {
  switch (conf) {
    case 'line': {
      return [horizontalRow(num, 0, r)]
    }
    case 'separate': {
      return Array(num).fill([[0, 0]])
    }
    default: {
      const result: Point[][] = []
      for (const points of conf) {
        const mappedPoints: Point[] = []
        for (const point of points) {
          mappedPoints.push([
            Math.floor(point[0] * r),
            Math.floor(point[1] * r),
          ])
        }
        result.push(mappedPoints)
      }
      return result
    }
  }
}
