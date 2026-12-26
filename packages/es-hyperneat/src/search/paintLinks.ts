import type { Connection, Phenotype } from '@neat-evolution/core'
import { POINT_SCALE, type Point } from '@neat-evolution/hyperneat'

import { WeightPainter } from './WeightPainter.ts'

/** A painted weight that is not above this makes no link. */
const SMALLEST_WEIGHT = 0.1

/**
 * Paints the links between points that are all known. There is nothing to search for then.
 * @param {Point[]} from - Where the links start
 * @param {Point[]} to - Where they end
 * @param {Phenotype} cppn - The CPPN that paints the weights
 * @param {number} output - Which of its outputs is the weight
 * @param {(point: Point) => number} keyOf - Gives each point its number
 * @returns {Array<Connection<number, number>>} The links
 */
export function paintLinks<K extends number>(
  from: Point[],
  to: Point[],
  cppn: Phenotype,
  output: number,
  keyOf: (point: Point) => K
): Array<Connection<K, number>> {
  const painter = new WeightPainter(cppn, output, false, 1)
  const links: Array<Connection<K, number>> = []
  const toKeys = to.map(keyOf)
  for (const start of from) {
    const startKey = keyOf(start)
    painter.startFrom(start[0] / POINT_SCALE, start[1] / POINT_SCALE)
    for (const [i, end] of to.entries()) {
      const weight = painter.paintOne(
        end[0] / POINT_SCALE,
        end[1] / POINT_SCALE
      )
      if (Math.abs(weight) > SMALLEST_WEIGHT) {
        links.push([startKey, toKeys[i] as K, weight])
      }
    }
  }
  return links
}
