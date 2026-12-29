import {
  Activation,
  isActionEdge,
  isActionNode,
  type NodeKey,
  NodeType,
  nodeKeyToType,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  type PhenotypeRecurrentLink,
  resolveOutputActivation,
  resolveOutputActivationGroups,
  toNodeKey,
} from '@neat-evolution/core'
import type { NEATContext } from './NEATContext.ts'
import type { NEATGenome } from './NEATGenome.ts'

export const createPhenotype: PhenotypeFactory<NEATGenome, NEATContext> = (
  genome: NEATGenome
): Phenotype => {
  const order = genome.connections.sortTopologically()

  const recurrentSourceLinks: Array<{
    from: NodeKey
    to: NodeKey
    weight: number
  }> = []
  for (const link of genome.links.values()) {
    if (link.recurrent === true) {
      recurrentSourceLinks.push(link)
    }
  }

  const inputLength = genome.inputs.size
  const inputs: number[] = new Array(inputLength)
  const nodeMapping = new Map<NodeKey, number>()
  for (let i = 0; i < inputLength; i++) {
    inputs[i] = i
    nodeMapping.set(toNodeKey(NodeType.Input, i), i)
  }

  let hiddenCount = 0
  const activatedNodes = new Set<NodeKey>()
  for (const action of order) {
    const node = action[0]
    if (isActionNode(action)) {
      activatedNodes.add(node)
      if (nodeKeyToType(node) === NodeType.Hidden) {
        nodeMapping.set(node, inputLength + hiddenCount)
        hiddenCount++
      }
    }
  }

  for (const link of recurrentSourceLinks) {
    for (const nodeKey of [link.from, link.to]) {
      if (
        nodeKeyToType(nodeKey) === NodeType.Hidden &&
        !nodeMapping.has(nodeKey)
      ) {
        nodeMapping.set(nodeKey, inputLength + hiddenCount)
        hiddenCount++
      }
    }
  }

  const outputLength = genome.outputs.size
  const outputs: number[] = new Array(outputLength)
  const offset = inputLength + hiddenCount
  for (let i = 0; i < outputLength; i++) {
    outputs[i] = i + offset
    nodeMapping.set(toNodeKey(NodeType.Output, i), i + offset)
  }

  // Map output node keys to their output index for per-group activation
  const outputIndexByNode = new Map<NodeKey, number>()
  for (let i = 0; i < outputLength; i++) {
    outputIndexByNode.set(toNodeKey(NodeType.Output, i), i)
  }

  const hiddenActivation = genome.genomeOptions.hiddenActivation
  const outputActivationSpec = genome.genomeOptions.outputActivation
  const actions: PhenotypeAction[] = new Array(order.length)
  for (let i = 0; i < order.length; i++) {
    const action = order[i] as (typeof order)[number]
    if (isActionEdge(action)) {
      const [from, to, weight] = action
      actions[i] = [
        PhenotypeActionType.Link,
        nodeMapping.get(from) as number,
        nodeMapping.get(to) as number,
        weight,
      ]
    } else {
      const [nodeKey] = action
      const nodeBias = genome.getNodeByKey(nodeKey)?.bias ?? 0
      const outputIndex = outputIndexByNode.get(nodeKey)
      let activation = hiddenActivation
      if (nodeKeyToType(nodeKey) === NodeType.Input) {
        activation = Activation.None // The network reads its inputs as they are.
      } else if (outputIndex !== undefined) {
        activation = resolveOutputActivation(outputActivationSpec, outputIndex)
      }
      actions[i] = [
        PhenotypeActionType.Activation,
        nodeMapping.get(nodeKey) as number,
        nodeBias,
        activation,
      ]
    }
  }

  let recurrentLinks: PhenotypeRecurrentLink[] | undefined
  if (recurrentSourceLinks.length > 0) {
    for (const link of recurrentSourceLinks) {
      for (const nodeKey of [link.from, link.to]) {
        if (activatedNodes.has(nodeKey)) continue
        activatedNodes.add(nodeKey)
        const mapped = nodeMapping.get(nodeKey)
        if (mapped === undefined) continue
        const nodeBias = genome.getNodeByKey(nodeKey)?.bias ?? 0
        const outputIndex = outputIndexByNode.get(nodeKey)
        let activation = hiddenActivation
        if (nodeKeyToType(nodeKey) === NodeType.Input) {
          activation = Activation.None
        } else if (outputIndex !== undefined) {
          activation = resolveOutputActivation(
            outputActivationSpec,
            outputIndex
          )
        }
        actions.push([
          PhenotypeActionType.Activation,
          mapped,
          nodeBias,
          activation,
        ])
      }
    }

    recurrentLinks = []
    for (const link of recurrentSourceLinks) {
      const fromIdx = nodeMapping.get(link.from)
      const toIdx = nodeMapping.get(link.to)
      if (fromIdx !== undefined && toIdx !== undefined) {
        recurrentLinks.push([fromIdx, toIdx, link.weight])
      }
    }
  }

  return {
    length: offset + outputLength,
    inputs,
    outputs,
    actions,
    ...(recurrentLinks !== undefined && recurrentLinks.length > 0
      ? { recurrentLinks }
      : {}),
    ...(typeof outputActivationSpec === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            outputActivationSpec,
            outputs.length
          ),
        }),
  }
}
