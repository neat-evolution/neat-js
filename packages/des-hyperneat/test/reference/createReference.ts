import {
  Activation,
  isActionEdge,
  type LinkKey,
  type NodeKey,
  NodeType,
  nodeKeyToType,
  type Phenotype,
  toLinkKey,
  toNodeKey,
} from '@neat-evolution/core'
import { createPhenotype as createCPPNPhenotype } from '@neat-evolution/cppn'
import { ConnectionSearch } from '@neat-evolution/es-hyperneat'
import { createExecutor, toActivationFunction } from '@neat-evolution/executor'
import type { Point } from '@neat-evolution/hyperneat'

import type { DESHyperNEATGenome } from '../../src/index.ts'

import { SimpleNetwork } from './SimpleNetwork.ts'

const paint = (cppn: Phenotype, from: Point, to: Point, output = 0): number =>
  Math.tanh(
    createExecutor(cppn).forward([
      ...from,
      ...to,
      Math.hypot(to[0] - from[0], to[1] - from[1]),
    ])[output] as number
  )

const nameOf = (nodeKey: NodeKey, point: Point) => `${nodeKey} at ${point}`

/**
 * Follows the method step by step: every node has a plane of its own with points, and every link leads
 * from the points of one plane to those of another. The inputs are on plane I0, the outputs on O0.
 */
export const createReference = (
  genome: DESHyperNEATGenome,
  inputs: Point[],
  outputs: Point[]
) => {
  const options = genome.genomeOptions
  const inputKey = toNodeKey(NodeType.Input, 0)
  const outputKey = toNodeKey(NodeType.Output, 0)
  const outputNames = outputs.map((point) => nameOf(outputKey, point))
  const planes = new Map<NodeKey, Map<string, Point>>()
  const planeOf = (nodeKey: NodeKey) => {
    const plane = planes.get(nodeKey) ?? new Map<string, Point>()
    planes.set(nodeKey, plane)
    return plane
  }
  for (const point of inputs) planeOf(inputKey).set(String(point), point)

  const network = new SimpleNetwork((name) => {
    const [key = '', place = ''] = name.split(' at ')
    const nodeKey = Number(key) as NodeKey
    const [x = 0, y = 0] = place.split(',').map(Number)
    const cppn = createCPPNPhenotype(genome.getNodeCPPN(nodeKey) as never)
    return {
      bias:
        (genome.getNodeByKey(nodeKey)?.bias ?? 0) +
        3 * paint(cppn, [0, 0], [x, y], 1),
      activate: toActivationFunction(
        outputNames.includes(name) ? Activation.Linear : Activation.Tanh
      ),
    }
  })

  const search = (cppn: Phenotype, point: Point, reverse: boolean): Point[] => {
    const cells = new ConnectionSearch(cppn, 0, reverse, options)
    return cells
      .from(point[0], point[1])
      .map((cell): Point => [cells.x[cell] as number, cells.y[cell] as number])
  }

  /** Looks for points inside one plane, layer by layer. */
  const goDeeper = (nodeKey: NodeKey, start: Point[], reverse: boolean) => {
    const cppn = createCPPNPhenotype(genome.getNodeCPPN(nodeKey) as never)
    const closed = new Set(start.map(String))
    let layer = start
    for (let i = 0; i < (genome.getDepth(nodeKey) ?? 0); i++) {
      const next = new Map<string, Point>()
      for (const point of layer) {
        for (const found of search(cppn, point, reverse)) {
          if (closed.has(String(found))) continue
          next.set(String(found), found)
          const [from, to] = reverse ? [found, point] : [point, found]
          network.add(
            nameOf(nodeKey, from),
            nameOf(nodeKey, to),
            3 * paint(cppn, from, to)
          )
        }
      }
      for (const [name, point] of next) {
        closed.add(name)
        planeOf(nodeKey).set(name, point)
      }
      layer = [...next.values()]
    }
  }

  const followLink = (from: NodeKey, to: NodeKey, key: LinkKey) => {
    const cppn = createCPPNPhenotype(genome.getLinkCPPN(from, to) as never)
    const weight = genome.links.get(key)?.weight ?? 0
    const add = (start: Point, end: Point) => {
      network.add(
        nameOf(from, start),
        nameOf(to, end),
        3 * weight * paint(cppn, start, end)
      )
    }
    const isOutput = to === outputKey
    // Forward to the points of a hidden node, or to those inside the plane of the outputs.
    if (!isOutput || (genome.getDepth(to) ?? 0) > 0) {
      for (const start of planeOf(from).values()) {
        for (const end of search(cppn, start, false)) {
          if (isOutput && outputNames.includes(nameOf(to, end))) continue
          planeOf(to).set(String(end), end)
          add(start, end)
        }
      }
    }
    if (!isOutput) return
    for (const end of outputs) {
      const starts =
        nodeKeyToType(from) === NodeType.Input
          ? inputs.filter((start) => Math.abs(paint(cppn, start, end)) > 0.1)
          : search(cppn, end, true)
      for (const start of starts) add(start, end)
    }
  }

  for (const step of genome.connections.sortTopologically()) {
    if (isActionEdge(step)) {
      const [from, to] = step
      followLink(from, to, toLinkKey(from, to))
    } else if (step[0] === outputKey) {
      goDeeper(outputKey, outputs, true)
    } else {
      goDeeper(step[0], [...planeOf(step[0]).values()], false)
    }
  }

  return (values: number[]) =>
    network.run(
      new Map(
        inputs.map((point, i) => [nameOf(inputKey, point), values[i] ?? 0])
      ),
      outputNames
    )
}
