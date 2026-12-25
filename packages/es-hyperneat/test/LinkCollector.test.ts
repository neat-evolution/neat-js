import { Connections } from '@neat-evolution/core'
import { createRNG, type RNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import { LinkCollector } from '../src/index.ts'

type Link = [from: number, to: number, weight: number]

/** Links without a circle, in any order, between nodes whose numbers say nothing about their place. */
function createRandomLinks(rng: RNG, size: number): Link[] {
  const shuffle = <T>(list: T[]): T[] => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = rng.genIntRange(0, i + 1)
      const other = list[j] as T
      list[j] = list[i] as T
      list[i] = other
    }
    return list
  }
  const nodes = shuffle(Array.from({ length: size }, (_, i) => i))
  const links: Link[] = []
  for (let i = 0; i < size; i++) {
    for (let j = i + 1; j < size; j++) {
      if (rng.gen() < 0.25) {
        links.push([nodes[i] as number, nodes[j] as number, rng.gen()])
      }
    }
  }
  return shuffle(links)
}

function collect(links: Link[], inputs: number[], outputs: number[]) {
  const collector = new LinkCollector()
  for (const link of links) collector.add(...link)
  const order = collector.connect(inputs, outputs)
  const steps: number[][] = []
  order.forEachStep(
    (node) => steps.push([node]),
    (from, to, weight) => steps.push([from, to, weight])
  )
  return { order, steps }
}

describe('LinkCollector', () => {
  test('keeps and orders the same steps as Connections', () => {
    const rng = createRNG('link-collector')
    let removed = 0
    for (let i = 0; i < 300; i++) {
      const size = rng.genIntRange(4, 16)
      const links = createRandomLinks(rng, size)
      const hasInput = new Set(links.map(([, to]) => to))
      const hasOutput = new Set(links.map(([from]) => from))
      const nodes = Array.from({ length: size }, (_, node) => node)
      // Some of the ends are not inputs or outputs, so what hangs on them goes.
      const inputs = nodes.filter((n) => !hasInput.has(n) && rng.gen() < 0.7)
      const outputs = nodes.filter(
        (n) => !hasOutput.has(n) && !inputs.includes(n) && rng.gen() < 0.7
      )

      const connections = new Connections<number, number>(links)
      const pruned = connections.prune(new Set(inputs), new Set(outputs), true)
      const { order, steps } = collect(links, inputs, outputs)

      expect(steps).toEqual(connections.sortTopologically())
      expect(nodes.filter((node) => order.isRemoved(node))).toEqual(
        nodes.filter((node) => pruned.has(node))
      )
      removed += pruned.size
    }
    expect(removed).toBeGreaterThan(100)
  })

  test('has no steps when nothing connects the inputs with the outputs', () => {
    const { order, steps } = collect([[0, 2, 1]], [0], [1])

    expect(steps).toEqual([])
    expect(order.isRemoved(2)).toBe(true)
    expect(order.isRemoved(0)).toBe(false)
    expect(collect([], [0], [1]).steps).toEqual([])
  })
})
