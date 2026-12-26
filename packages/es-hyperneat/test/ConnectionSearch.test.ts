import {
  Activation,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
} from '@neat-evolution/core'
import { createExecutor } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  ConnectionSearch,
  defaultSearchOptions,
  type SearchOptions,
} from '../src/index.ts'
import { WeightPainter } from '../src/search/WeightPainter.ts'

import { findConnectionsByTree } from './reference/findConnectionsByTree.ts'

const activations = [
  Activation.Tanh,
  Activation.Sine,
  Activation.Gaussian,
  Activation.Step,
  Activation.Abs,
  Activation.Exp,
  Activation.None,
]

/** A CPPN with 4 inputs, 2 outputs, and hidden nodes that read any earlier node. */
function createRandomCPPN(rng: RNG): Phenotype {
  const hidden = rng.genIntRange(0, 5)
  const length = 4 + hidden + 2
  const actions: PhenotypeAction[] = []
  for (let node = 4; node < length; node++) {
    const sources = node < 4 + hidden ? node : 4 + hidden
    for (let from = 0; from < sources; from++) {
      if (rng.gen() < 0.6) {
        const weight = (rng.gen() - 0.5) * 8
        actions.push([PhenotypeActionType.Link, from, node, weight])
      }
    }
    const activation =
      activations[rng.genIntRange(0, activations.length)] ?? Activation.Tanh
    const bias = rng.gen() - 0.5
    actions.push([PhenotypeActionType.Activation, node, bias, activation])
  }
  return {
    length,
    inputs: [0, 1, 2, 3],
    outputs: [length - 2, length - 1],
    actions,
  }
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
      const search = new ConnectionSearch(cppn, reverse, options)
      const executor = createExecutor(cppn)
      // Several points, since a search keeps what it calculated for the ones before.
      for (let point = 0; point < 3; point++) {
        const x = rng.gen() * 2 - 1
        const y = rng.gen() * 2 - 1
        const expected = findConnectionsByTree(x, y, executor, reverse, options)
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
        executor: createExecutor(cppn),
        search: new ConnectionSearch(cppn, reverse, defaultSearchOptions),
      }
    })
    for (let round = 0; round < 5; round++) {
      for (const { reverse, executor, search } of searches) {
        const x = rng.gen()
        const y = rng.gen()
        expect(findConnections(search, x, y)).toEqual(
          findConnectionsByTree(x, y, executor, reverse, defaultSearchOptions)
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
      const executor = createExecutor(cppn)
      const reverse = i % 2 === 1
      const painter = new WeightPainter(cppn, reverse, 4)
      const { grid } = painter
      const weightTo = (x: number, y: number, x2: number, y2: number) =>
        executor.forward(reverse ? [x2, y2, x, y] : [x, y, x2, y2])[0]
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
