import { describe, expect, test } from 'vite-plus/test'

import { Connections } from '../src/Connections.ts'
import {
  DEFAULT_PRUNE_MIN_LINKS,
  DEFAULT_PRUNE_MIN_WEIGHT,
  type PrunableGenome,
  type PrunableLink,
  pruneGenome,
  pruneLinkWeights,
} from '../src/genome/prune.ts'
import { type LinkKey, toLinkKey } from '../src/link/linkRefToKey.ts'
import { type NodeKey, nodeRefToKey } from '../src/node/nodeRefToKey.ts'
import { NodeType } from '../src/node/NodeType.ts'

function inputKey(id: number): NodeKey {
  return nodeRefToKey({ type: NodeType.Input, id })
}

function hiddenKey(id: number): NodeKey {
  return nodeRefToKey({ type: NodeType.Hidden, id })
}

function outputKey(id: number): NodeKey {
  return nodeRefToKey({ type: NodeType.Output, id })
}

function createMockGenome(
  inputs: NodeKey[],
  hidden: NodeKey[],
  outputs: NodeKey[],
  links: PrunableLink[]
): PrunableGenome {
  const inputMap = new Map<NodeKey, unknown>(inputs.map((k) => [k, { k }]))
  const hiddenMap = new Map<NodeKey, unknown>(hidden.map((k) => [k, { k }]))
  const outputMap = new Map<NodeKey, unknown>(outputs.map((k) => [k, { k }]))
  const linkMap = new Map<LinkKey, PrunableLink>()
  const connections = new Connections<NodeKey, number>()

  for (const link of links) {
    const key = toLinkKey(link.from, link.to)
    linkMap.set(key, { ...link })
    connections.add(link.from, link.to, link.weight, true)
  }

  return {
    inputs: inputMap,
    hiddenNodes: hiddenMap,
    outputs: outputMap,
    links: linkMap,
    connections,
  }
}

describe('pruneLinkWeights', () => {
  test('uses defaults minWeight=0.05 and minLinks=40', () => {
    expect(DEFAULT_PRUNE_MIN_WEIGHT).toBe(0.05)
    expect(DEFAULT_PRUNE_MIN_LINKS).toBe(40)
  })

  test('drops links strictly below minWeight and preserves order', () => {
    const i0 = inputKey(0)
    const i1 = inputKey(1)
    const i2 = inputKey(2)
    const o0 = outputKey(0)

    const links: PrunableLink[] = [
      { from: i0, to: o0, weight: 0.5 },
      { from: i1, to: o0, weight: 0.04 },
      { from: i2, to: o0, weight: -0.05 },
    ]

    const pruned = pruneLinkWeights(links, { minWeight: 0.05, minLinks: 0 })
    expect(pruned).toEqual([
      { from: i0, to: o0, weight: 0.5 },
      { from: i2, to: o0, weight: -0.05 },
    ])
  })

  test('respects minLinks floor by keeping the strongest weak links', () => {
    const o0 = outputKey(0)
    const links: PrunableLink[] = Array.from({ length: 10 }, (_, i) => ({
      from: inputKey(i),
      to: o0,
      weight: (i + 1) * 0.005 * (i % 2 === 0 ? 1 : -1),
    }))

    const pruned = pruneLinkWeights(links, { minWeight: 0.5, minLinks: 4 })
    expect(pruned).toHaveLength(4)
    expect(pruned.map((l) => Math.abs(l.weight))).toEqual([
      0.035, 0.04, 0.045, 0.05,
    ])
  })

  test('keeps all links when links.length <= minLinks', () => {
    const o0 = outputKey(0)
    const links: PrunableLink[] = [
      { from: inputKey(0), to: o0, weight: 0.001 },
      { from: inputKey(1), to: o0, weight: -0.002 },
    ]

    const pruned = pruneLinkWeights(links, { minWeight: 10, minLinks: 40 })
    expect(pruned).toHaveLength(2)
  })

  test('preserves strongest incoming link for each connected output', () => {
    const i0 = inputKey(0)
    const i1 = inputKey(1)
    const i2 = inputKey(2)
    const o0 = outputKey(0)
    const o1 = outputKey(1)
    const o2 = outputKey(2)

    const links: PrunableLink[] = [
      { from: i0, to: o0, weight: 0.8 },
      { from: i1, to: o1, weight: 0.01 },
      { from: i2, to: o1, weight: -0.03 },
    ]

    const pruned = pruneLinkWeights(links, {
      minWeight: 0.05,
      minLinks: 0,
      outputKeys: new Set([o0, o1, o2]),
    })

    expect(pruned).toEqual([
      { from: i0, to: o0, weight: 0.8 },
      { from: i2, to: o1, weight: -0.03 },
    ])
  })

  test('is deterministic across repeated calls', () => {
    const o0 = outputKey(0)
    const links: PrunableLink[] = [
      { from: inputKey(0), to: o0, weight: 0.02 },
      { from: inputKey(1), to: o0, weight: -0.02 },
      { from: inputKey(2), to: o0, weight: 0.02 },
      { from: inputKey(3), to: o0, weight: 0.01 },
    ]

    const first = pruneLinkWeights(links, { minWeight: 0.5, minLinks: 2 })
    const second = pruneLinkWeights(links, { minWeight: 0.5, minLinks: 2 })
    expect(first).toEqual(second)
    expect(first.map((l) => l.from)).toEqual([inputKey(0), inputKey(1)])
  })

  test('rejects invalid minWeight or minLinks options', () => {
    expect(() => pruneLinkWeights([], { minWeight: -1 })).toThrow('minWeight')
    expect(() => pruneLinkWeights([], { minWeight: Number.NaN })).toThrow(
      'minWeight'
    )
    expect(() => pruneLinkWeights([], { minLinks: -1 })).toThrow('minLinks')
    expect(() => pruneLinkWeights([], { minLinks: 1.5 })).toThrow('minLinks')
  })
})

describe('pruneGenome', () => {
  test('removes weak links and cleans up cascading orphan hidden nodes', () => {
    const i0 = inputKey(0)
    const i1 = inputKey(1)
    const h0 = hiddenKey(0)
    const h1 = hiddenKey(1)
    const h2 = hiddenKey(2)
    const o0 = outputKey(0)

    const genome = createMockGenome(
      [i0, i1],
      [h0, h1, h2],
      [o0],
      [
        // Live path: i0 -> h0 -> o0
        { from: i0, to: h0, weight: 0.9 },
        { from: h0, to: o0, weight: 0.8 },
        // Dead chain: i1 -(weak)-> h1 -> h2 -> o0
        { from: i1, to: h1, weight: 0.01 },
        { from: h1, to: h2, weight: 0.7 },
        { from: h2, to: o0, weight: 0.6 },
      ]
    )

    const result = pruneGenome(genome, { minWeight: 0.05, minLinks: 0 })

    expect(result).toEqual({
      removedLinks: 3,
      removedHiddenNodes: 2,
      remainingLinks: 2,
      remainingHiddenNodes: 1,
    })
    expect(Array.from(genome.hiddenNodes.keys())).toEqual([h0])
    expect(genome.inputs.has(i0)).toBe(true)
    expect(genome.inputs.has(i1)).toBe(true)
    expect(genome.outputs.has(o0)).toBe(true)
    expect(genome.connections.hasConnection(i0, h0)).toBe(true)
    expect(genome.connections.hasConnection(h0, o0)).toBe(true)
    expect(genome.connections.hasConnection(h1, h2)).toBe(false)
    expect(genome.connections.hasConnection(h2, o0)).toBe(false)
  })

  test('removes hidden nodes with no outgoing path', () => {
    const i0 = inputKey(0)
    const h0 = hiddenKey(0)
    const o0 = outputKey(0)

    const genome = createMockGenome(
      [i0],
      [h0],
      [o0],
      [
        { from: i0, to: o0, weight: 0.5 },
        { from: i0, to: h0, weight: 0.4 },
        { from: h0, to: o0, weight: 0.01 },
      ]
    )

    const result = pruneGenome(genome, { minWeight: 0.05, minLinks: 0 })
    expect(result.removedHiddenNodes).toBe(1)
    expect(result.removedLinks).toBe(2)
    expect(genome.hiddenNodes.size).toBe(0)
    expect(genome.links.size).toBe(1)
    expect(genome.connections.hasConnection(i0, o0)).toBe(true)
  })

  test('removes completely isolated hidden nodes', () => {
    const i0 = inputKey(0)
    const h0 = hiddenKey(0)
    const o0 = outputKey(0)

    const genome = createMockGenome(
      [i0],
      [h0],
      [o0],
      [{ from: i0, to: o0, weight: 0.5 }]
    )

    const result = pruneGenome(genome, { minWeight: 0.05, minLinks: 0 })
    expect(result.removedHiddenNodes).toBe(1)
    expect(result.removedLinks).toBe(0)
    expect(genome.hiddenNodes.size).toBe(0)
  })

  test('never disconnects an output node that had incoming links', () => {
    const i0 = inputKey(0)
    const i1 = inputKey(1)
    const o0 = outputKey(0)
    const o1 = outputKey(1)

    const genome = createMockGenome(
      [i0, i1],
      [],
      [o0, o1],
      [
        { from: i0, to: o0, weight: 0.9 },
        { from: i0, to: o1, weight: 0.01 },
        { from: i1, to: o1, weight: -0.02 },
      ]
    )

    const result = pruneGenome(genome, { minWeight: 0.05, minLinks: 0 })
    expect(result.remainingLinks).toBe(2)
    expect(genome.connections.hasConnection(i0, o0)).toBe(true)
    expect(genome.connections.hasConnection(i1, o1)).toBe(true)
  })

  test('prunes weak recurrent links without throwing on connections.delete', () => {
    const i0 = inputKey(0)
    const o0 = outputKey(0)
    const o1 = outputKey(1)

    const genome = createMockGenome(
      [i0],
      [],
      [o0, o1],
      [
        { from: i0, to: o0, weight: 0.8 },
        { from: i0, to: o1, weight: 0.9 },
      ]
    )

    // Add weak and strong recurrent links directly to genome.links (not connections).
    const weakRecKey = toLinkKey(o0, o0)
    const strongRecKey = toLinkKey(o1, o0)
    genome.links.set(weakRecKey, {
      from: o0,
      to: o0,
      weight: 0.01,
      recurrent: true,
    } as typeof genome.links extends Map<number, infer L> ? L : never)
    genome.links.set(strongRecKey, {
      from: o1,
      to: o0,
      weight: 0.6,
      recurrent: true,
    } as typeof genome.links extends Map<number, infer L> ? L : never)

    const result = pruneGenome(genome, { minWeight: 0.05, minLinks: 0 })
    expect(result.removedLinks).toBe(1)
    expect(result.remainingLinks).toBe(3)
    expect(genome.links.has(weakRecKey)).toBe(false)
    expect(genome.links.has(strongRecKey)).toBe(true)
    expect(genome.connections.hasConnection(i0, o0)).toBe(true)
    expect(genome.connections.hasConnection(i0, o1)).toBe(true)
  })
})
