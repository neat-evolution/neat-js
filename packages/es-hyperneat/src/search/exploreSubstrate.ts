import type { Connection, Phenotype } from '@neat-evolution/core'
import { POINT_SCALE, type Point } from '@neat-evolution/hyperneat'

import type { SearchOptions } from './SearchOptions.ts'

import { ConnectionSearch } from './ConnectionSearch.ts'

/**
 * Finds hidden points and their links, layer by layer.
 * @param {Point[]} start - Where the search starts
 * @param {Point[]} known - Points that it must not find. Their links are painted without a search
 * @param {Phenotype} cppn - The CPPN that paints the weights
 * @param {number} output - Which of its outputs is the weight
 * @param {number} depth - How many layers to look for
 * @param {boolean} reverse - The links lead to `start`, and not away from it
 * @param {SearchOptions} options - How fine to search and what to keep
 * @param {(point: Point) => number} keyOf - Gives each point its number
 * @returns {[Point[][], Array<Connection<number, number>>]} The layers, `start` first, and the links
 */
export function exploreSubstrate<K extends number>(
  start: Point[],
  known: Point[],
  cppn: Phenotype,
  output: number,
  depth: number,
  reverse: boolean,
  options: SearchOptions,
  keyOf: (point: Point) => K
): [Point[][], Array<Connection<K, number>>] {
  const knownKeys = new Set(known.map(keyOf))
  const nodes: Point[][] = [start]
  const connections: Array<Connection<K, number>> = []
  const resolutionReciprocal = 1 / POINT_SCALE
  const search = new ConnectionSearch(cppn, output, reverse, options)

  // Every find is the middle of a cell, so each cell needs its point and key only once.
  const points: Array<Point | undefined> = new Array(search.x.length)
  const keys: K[] = new Array(search.x.length)
  const isClosed = new Uint8Array(search.x.length)
  const foundIn = new Uint32Array(search.x.length)

  for (let d = 0; d < depth; d++) {
    const layer = nodes[d] as Point[]
    const nextLayer: Point[] = []
    const nextCells: number[] = []

    // Search from all nodes within previous layer of discoveries
    for (const node of layer) {
      const [x, y] = node
      const cells = search.from(
        x * resolutionReciprocal,
        y * resolutionReciprocal
      )
      const nodeKey = keyOf(node)
      for (const cell of cells) {
        let point = points[cell]
        if (point === undefined) {
          // Use Math.trunc to match Rust's `as i64` truncation toward zero
          point = [
            Math.trunc((search.x[cell] as number) * POINT_SCALE),
            Math.trunc((search.y[cell] as number) * POINT_SCALE),
          ]
          points[cell] = point
          const key = keyOf(point)
          keys[cell] = key
          if (knownKeys.has(key)) isClosed[cell] = 1
        }
        if (isClosed[cell] === 1) continue

        const key = keys[cell] as K
        const weight = search.weights[cell] as number
        connections.push(
          reverse ? [key, nodeKey, weight] : [nodeKey, key, weight]
        )
        if (foundIn[cell] === d + 1) continue
        foundIn[cell] = d + 1
        nextLayer.push(point)
        nextCells.push(cell)
      }
    }

    // Stop search if there are no more nodes to search
    if (nextLayer.length === 0) break
    for (const cell of nextCells) isClosed[cell] = 1
    nodes.push(nextLayer)
  }

  return [nodes, connections]
}
