import type { Connection } from '@neat-evolution/core'
import { POINT_SCALE, type Point } from '@neat-evolution/hyperneat'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import {
  ConnectionSearch,
  defaultSearchOptions,
  exploreSubstrate,
  paintLinks,
} from '../src/index.ts'

import { createRandomCPPN } from './createRandomCPPN.ts'

const keyOf = ([x, y]: Point): number => x * 1e10 + y
const at = (x: number, y: number): Point => [x * POINT_SCALE, y * POINT_SCALE]

const start = [at(-1, -1), at(0.3, -1)]
const known = [...start, at(0.125, 0.125)]

describe('exploreSubstrate', () => {
  test.each([false, true])(
    'goes on from what it found, reverse: %s',
    (reverse) => {
      const rng = createRNG('explore')
      let found = 0
      for (let i = 0; i < 50; i++) {
        const cppn = createRandomCPPN(rng)
        const [layers, links] = exploreSubstrate(
          start,
          known,
          cppn,
          0,
          3,
          reverse,
          defaultSearchOptions,
          keyOf
        )

        // The same with sets, one search after the other.
        const search = new ConnectionSearch(
          cppn,
          0,
          reverse,
          defaultSearchOptions
        )
        const closed = new Set(known.map(keyOf))
        const expected: Array<Connection<number, number>> = []
        let layer = start
        for (const [depth, points] of layers.entries()) {
          expect(points).toEqual(layer)
          if (depth === 3) break
          const next = new Map<number, Point>()
          for (const point of layer) {
            const cells = search.from(
              point[0] / POINT_SCALE,
              point[1] / POINT_SCALE
            )
            for (const cell of cells) {
              const other = at(
                search.x[cell] as number,
                search.y[cell] as number
              )
              const key = keyOf(other)
              if (closed.has(key)) continue
              next.set(key, other)
              const weight = search.weights[cell] as number
              expected.push(
                reverse
                  ? [key, keyOf(point), weight]
                  : [keyOf(point), key, weight]
              )
            }
          }
          for (const key of next.keys()) closed.add(key)
          layer = Array.from(next.values())
        }
        expect(links).toEqual(expected)
        found += links.length
      }
      expect(found).toBeGreaterThan(100)
    }
  )
})

describe('paintLinks', () => {
  test('paints all links between known points, without the weak ones', () => {
    const cppn = createRandomCPPN(createRNG('paint'))
    const search = new ConnectionSearch(cppn, 0, false, defaultSearchOptions)
    const cells = [7, 12, 20]
    const ends = cells.map((cell) =>
      at(search.x[cell] as number, search.y[cell] as number)
    )
    const expected = start.flatMap((point) => {
      search.from(point[0] / POINT_SCALE, point[1] / POINT_SCALE)
      return cells.flatMap((cell, i) => {
        const weight = search.weights[cell] as number
        const link = [keyOf(point), keyOf(ends[i] as Point), weight]
        return Math.abs(weight) > 0.1 ? [link] : []
      })
    })

    expect(expected.length).toBeGreaterThan(0)
    expect(paintLinks(start, ends, cppn, 0, keyOf)).toEqual(expected)
  })

  test('gives the same links when there are too many for one batch', () => {
    const cppn = createRandomCPPN(createRNG('paint'))
    const ends = Array.from({ length: 700 }, (_, i) => at(i / 700, 1))
    const expected = start.flatMap((point) =>
      ends.flatMap((end) => paintLinks([point], [end], cppn, 0, keyOf))
    )

    expect(expected.length).toBeGreaterThan(0)
    expect(paintLinks(start, ends, cppn, 0, keyOf)).toEqual(expected)
  })
})
