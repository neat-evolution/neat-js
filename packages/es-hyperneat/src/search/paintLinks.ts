import type { Connection, Phenotype } from '@neat-evolution/core'
import {
  BATCH_SIZE,
  createPainter,
  POINT_SCALE,
  type Point,
} from '@neat-evolution/hyperneat'

import { limitWeight } from './WeightPainter.ts'

/** A painted weight that is not above this makes no link. */
const SMALLEST_WEIGHT = 0.1

const createInput = () => new Float64Array(BATCH_SIZE)

// Where each link starts, where it ends and how long it is. Every batch writes them anew.
const startX = createInput()
const startY = createInput()
const endX = createInput()
const endY = createInput()
const lengths = createInput()
const inputs = [startX, startY, endX, endY, lengths]

/**
 * Paints the links between points that are all known. There is nothing to search for then, so HyperNEAT's
 * painter can paint many at once.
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
  const paint = createPainter(cppn)
  const links: Array<Connection<K, number>> = []
  let waiting: Array<[from: K, to: K]> = []
  const paintBatch = () => {
    const weights = paint({ output, size: waiting.length, inputs })
    for (const [i, [start, end]] of waiting.entries()) {
      const weight = limitWeight(weights[i] as number)
      if (Math.abs(weight) > SMALLEST_WEIGHT) links.push([start, end, weight])
    }
    waiting = []
  }

  const ends = to.map((point) => ({
    key: keyOf(point),
    x: point[0] / POINT_SCALE,
    y: point[1] / POINT_SCALE,
  }))
  for (const point of from) {
    const key = keyOf(point)
    const x = point[0] / POINT_SCALE
    const y = point[1] / POINT_SCALE
    for (const end of ends) {
      const i = waiting.length
      startX[i] = x
      startY[i] = y
      endX[i] = end.x
      endY[i] = end.y
      lengths[i] = Math.hypot(end.x - x, end.y - y)
      waiting.push([key, end.key])
      if (waiting.length === BATCH_SIZE) paintBatch()
    }
  }
  if (waiting.length > 0) paintBatch()
  return links
}
