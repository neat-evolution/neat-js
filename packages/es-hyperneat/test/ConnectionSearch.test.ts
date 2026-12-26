import type { Phenotype } from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  ConnectionSearch,
  defaultSearchOptions,
  type SearchOptions,
} from '../src/index.ts'
import { limitWeight, WeightPainter } from '../src/search/WeightPainter.ts'

import { createRandomCPPN } from './createRandomCPPN.ts'
import { findConnectionsByTree } from './reference/findConnectionsByTree.ts'

/** The same CPPN, asked for one link at a time. It works out the length itself. */
function readWeight(cppn: Phenotype, output: number) {
  const executor = createExecutor(cppn)
  return ([x0 = 0, y0 = 0, x1 = 0, y1 = 0]: ArrayLike<number> &
    Iterable<number>): number =>
    limitWeight(
      executor.forward([x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0)])[
        output
      ] as number
    )
}

const settings: Array<[string, Partial<SearchOptions>]> = [
  ['the defaults', {}],
  ['a coarse grid', { initialSearchDepth: 3, maxSearchDepth: 4 }],
  ['a fine grid', { initialSearchDepth: 2, maxSearchDepth: 6 }],
  ['the smallest grid', { initialSearchDepth: 0, maxSearchDepth: 0 }],
  [
    'more to look at than allowed',
    { initialSearchDepth: 5, maxSearchDepth: 3 },
  ],
  ['no band', { bandThreshold: 0 }],
  ['few finds', { maxDiscoveries: 8, maxOutgoing: 0 }],
  ['no limits', { maxDiscoveries: 0, maxOutgoing: 0 }],
  ['low thresholds', { divisionThreshold: 0.01, varianceThreshold: 0.01 }],
]

/** What a new search finds, in the form of the tree. */
function findConnections(
  search: ConnectionSearch,
  x: number,
  y: number
): Array<{ node: Point; edge: number }> {
  return search.from(x, y).map((cell) => ({
    node: [search.x[cell] as number, search.y[cell] as number],
    edge: search.weights[cell] as number,
  }))
}

describe('ConnectionSearch', () => {
  test.each(settings)('finds the same as the tree with %s', (_, changes) => {
    const options = { ...defaultSearchOptions, ...changes }
    const rng = createRNG('fast-search')
    let found = 0
    for (let i = 0; i < 100; i++) {
      const cppn = createRandomCPPN(rng)
      const reverse = i % 2 === 1
      const output = i % 3 === 0 ? 1 : 0
      const search = new ConnectionSearch(cppn, output, reverse, options)
      const read = readWeight(cppn, output)
      // Several points, since a search keeps what it calculated for the ones before.
      for (let point = 0; point < 3; point++) {
        const x = rng.gen() * 2 - 1
        const y = rng.gen() * 2 - 1
        const expected = findConnectionsByTree(x, y, read, reverse, options)
        expect(findConnections(search, x, y)).toEqual(expected)
        found += expected.length
      }
    }
    expect(found).toBeGreaterThan(100)
  })

  test('two searches can take turns', () => {
    const rng = createRNG('take-turns')
    const searches = [false, true].map((reverse) => {
      const cppn = createRandomCPPN(rng)
      return {
        reverse,
        read: readWeight(cppn, 0),
        search: new ConnectionSearch(cppn, 0, reverse, defaultSearchOptions),
      }
    })
    for (let round = 0; round < 5; round++) {
      for (const { reverse, read, search } of searches) {
        const x = rng.gen()
        const y = rng.gen()
        expect(findConnections(search, x, y)).toEqual(
          findConnectionsByTree(x, y, read, reverse, defaultSearchOptions)
        )
      }
    }
  })
})

describe('WeightPainter', () => {
  test('paints the same weights as the whole network', () => {
    const rng = createRNG('painter')
    for (let i = 0; i < 100; i++) {
      const cppn = createRandomCPPN(rng)
      const output = i % 3 === 0 ? 1 : 0
      const read = readWeight(cppn, output)
      const reverse = i % 2 === 1
      const painter = new WeightPainter(cppn, output, reverse, 4)
      const { grid } = painter
      const weightTo = (x: number, y: number, x2: number, y2: number) =>
        read(reverse ? [x2, y2, x, y] : [x, y, x2, y2])
      for (let point = 0; point < 3; point++) {
        const x = rng.gen() * 2 - 1
        const y = rng.gen() * 2 - 1
        const expected = Array.from(grid.x, (x2, cell) =>
          weightTo(x, y, x2, grid.y[cell] as number)
        )
        expect(!painter.isFlat || new Set(expected).size === 1).toBe(true)
        if (painter.isFlat) continue
        painter.startFrom(x, y)
        const weights = new Float64Array(grid.x.length)
        painter.paintFirst(21, weights)
        expect(Array.from(weights.subarray(0, 21))).toEqual(
          expected.slice(0, 21)
        )
        // Some of the finer cells, out of order.
        const cells = Int32Array.from([84, 30, 21, 47])
        painter.paintCells(cells, 4, weights)
        for (const cell of cells) {
          expect(weights[cell]).toBe(expected[cell])
        }
        expect(painter.paintOne(1.25, -3)).toBe(weightTo(x, y, 1.25, -3))
      }
    }
  })
})
