import {
  Activation,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
} from '@neat-evolution/core'
import type {
  CPPNContext,
  CPPNGenome,
  CPPNGenomeOptions,
} from '@neat-evolution/cppn'
import { createPhenotype as createCPPNPhenotype } from '@neat-evolution/cppn'
import { createExecutor } from '@neat-evolution/executor'
import { POINT_SCALE, type Point, parseNodes } from '@neat-evolution/hyperneat'

import { CPPN_LEO_OUTPUT, CPPNOutput, MAX_WEIGHT } from './cppn.ts'
import type { ESHyperNEATGenomeOptions } from './ESHyperNEATGenomeOptions.ts'
import { LinkCollector } from './LinkCollector.ts'
import { exploreSubstrate } from './search/exploreSubstrate.ts'
import { paintLinks } from './search/paintLinks.ts'
import { limitWeight } from './search/WeightPainter.ts'

export const createPhenotype: PhenotypeFactory<
  CPPNGenome<ESHyperNEATGenomeOptions>,
  CPPNContext<ESHyperNEATGenomeOptions>
> = (genome) => {
  const initConfig = genome.genomeOptions.initConfig
  if (initConfig == null) {
    throw new Error('initConfig is required')
  }
  const inputNodes = parseNodes(
    genome.genomeOptions.inputConfig,
    POINT_SCALE,
    initConfig.inputs,
    -1.0
  )
  const outputNodes = parseNodes(
    genome.genomeOptions.outputConfig,
    POINT_SCALE,
    initConfig.outputs,
    1.0
  )
  const depth = genome.genomeOptions.iterationLevel + 1

  const cppnPhenotype = createCPPNPhenotype(
    genome as unknown as CPPNGenome<CPPNGenomeOptions>
  )
  const cppn = createExecutor(cppnPhenotype)

  const pointIdByX = new Map<number, Map<number, number>>()
  const pointById = new Map<number, Point>()
  let nextPointId = 0
  const getOrCreatePointId = (point: Point): number => {
    const [x, y] = point
    let yMap = pointIdByX.get(x)
    if (yMap == null) {
      yMap = new Map<number, number>()
      pointIdByX.set(x, yMap)
    }
    const existing = yMap.get(y)
    if (existing != null) return existing
    const id = nextPointId
    nextPointId++
    yMap.set(y, id)
    pointById.set(id, point)
    return id
  }

  const known = [...inputNodes, ...outputNodes]
  const [layers, forwardConnections] = exploreSubstrate(
    inputNodes,
    known,
    cppnPhenotype,
    CPPNOutput.ToHidden,
    depth,
    false,
    genome.genomeOptions,
    getOrCreatePointId
  )

  const [reverseLayers, reverseConnections] = exploreSubstrate(
    outputNodes,
    known,
    cppnPhenotype,
    CPPNOutput.ToOutput,
    1,
    true,
    genome.genomeOptions,
    getOrCreatePointId
  )

  const inputNodeKeys = new Set<number>()
  const nodes = new Set<number>()
  for (const node of inputNodes) {
    const nodeKey = getOrCreatePointId(node)
    inputNodeKeys.add(nodeKey)
    nodes.add(nodeKey)
  }
  const outputNodeKeys = new Set<number>()
  for (const node of outputNodes) {
    outputNodeKeys.add(getOrCreatePointId(node))
  }
  if (
    inputNodeKeys.union(outputNodeKeys).size <
    inputNodes.length + outputNodes.length
  ) {
    throw new Error(
      'Two of the inputs and outputs have the same place. ES-HyperNEAT puts all of them on one plane, so give each its own place in `inputConfig` and `outputConfig`. 0.02 apart is enough.'
    )
  }

  const links = new LinkCollector()
  const directConnections = paintLinks(
    inputNodes,
    outputNodes,
    cppnPhenotype,
    CPPNOutput.Direct,
    getOrCreatePointId
  )
  const useLeo = genome.genomeOptions.useLeo === true
  const leoThreshold = genome.genomeOptions.leoThreshold ?? 0
  for (const connections of [
    forwardConnections,
    reverseConnections,
    directConnections,
  ]) {
    for (const [from, to, weight] of connections) {
      if (useLeo) {
        const fromPoint = pointById.get(from)
        const toPoint = pointById.get(to)
        if (fromPoint === undefined || toPoint === undefined) continue
        const x0 = fromPoint[0] / POINT_SCALE
        const y0 = fromPoint[1] / POINT_SCALE
        const x1 = toPoint[0] / POINT_SCALE
        const y1 = toPoint[1] / POINT_SCALE
        const leoVal = cppn.forward([
          x0,
          y0,
          x1,
          y1,
          Math.hypot(x1 - x0, y1 - y0),
        ])[CPPN_LEO_OUTPUT]
        if (
          leoVal === undefined ||
          !Number.isFinite(leoVal) ||
          leoVal <= leoThreshold
        ) {
          continue
        }
      }
      links.add(from, to, weight * MAX_WEIGHT)
    }
  }
  const linkOrder = links.connect(inputNodeKeys, outputNodeKeys)

  for (let i = 1; i < layers.length; i++) {
    const layer = layers[i] as Point[]
    for (const node of layer) {
      const nodeKey = getOrCreatePointId(node)
      if (!linkOrder.isRemoved(nodeKey)) {
        nodes.add(nodeKey)
      }
    }
  }

  for (const layer of reverseLayers) {
    for (const node of layer) {
      const nodeKey = getOrCreatePointId(node)
      if (!linkOrder.isRemoved(nodeKey)) {
        nodes.add(nodeKey)
      }
    }
  }

  for (const node of outputNodes) {
    nodes.add(getOrCreatePointId(node))
  }

  const firstOutputId = nodes.size - outputNodes.length
  const inputs = []
  for (let i = 0; i < inputNodes.length; i++) {
    inputs.push(i)
  }

  const outputs = []
  for (let i = firstOutputId; i < firstOutputId + outputNodes.length; i++) {
    outputs.push(i)
  }

  const nodeMapping = new Map<number, number>()
  let i = 0
  for (const node of nodes) {
    nodeMapping.set(node, i)
    i++
  }

  const actions: PhenotypeAction[] = []

  linkOrder.forEachStep(
    (node) => {
      const nodeIndex = nodeMapping.get(node) as number
      const point = pointById.get(node) as Point
      const normalizedX = point[0] / POINT_SCALE
      const normalizedY = point[1] / POINT_SCALE
      const isInput = inputNodeKeys.has(node)
      const length = Math.hypot(normalizedX, normalizedY)
      const bias = isInput
        ? 0
        : MAX_WEIGHT *
          limitWeight(
            cppn.forward([0, 0, normalizedX, normalizedY, length])[
              CPPNOutput.Bias
            ] as number
          )
      let activation = genome.genomeOptions.hiddenActivation
      if (isInput) {
        activation = Activation.None // The network reads its inputs as they are.
      } else if (nodeIndex >= firstOutputId) {
        activation = resolveOutputActivation(
          genome.genomeOptions.outputActivation,
          nodeIndex - firstOutputId
        )
      }
      actions.push([
        PhenotypeActionType.Activation,
        nodeIndex,
        bias,
        activation,
      ])
    },
    (from, to, weight) => {
      actions.push([
        PhenotypeActionType.Link,
        nodeMapping.get(from) as number,
        nodeMapping.get(to) as number,
        weight,
      ])
    }
  )

  return {
    length: nodes.size,
    inputs,
    outputs,
    actions,
    ...(typeof genome.genomeOptions.outputActivation === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            genome.genomeOptions.outputActivation,
            outputs.length
          ),
        }),
  }
}
