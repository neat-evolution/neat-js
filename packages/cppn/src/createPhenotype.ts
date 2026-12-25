import {
  isActionEdge,
  isActionNode,
  type NodeKey,
  NodeType,
  nodeKeyToType,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
  toNodeKey,
} from '@neat-evolution/core'
import type { CPPNContext } from './CPPNContext.ts'
import type { CPPNGenome } from './CPPNGenome.ts'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.ts'
import type { CPPNNode } from './CPPNNode.ts'

export const createPhenotype: PhenotypeFactory<
  CPPNGenome<CPPNGenomeOptions>,
  CPPNContext<CPPNGenomeOptions>
> = (genome): Phenotype => {
  const order = genome.connections.sortTopologically()

  const inputLength = genome.inputs.size
  const inputs: number[] = new Array(inputLength)
  const nodeMapping = new Map<NodeKey, number>()
  for (let i = 0; i < inputLength; i++) {
    inputs[i] = i
    nodeMapping.set(toNodeKey(NodeType.Input, i), i)
  }

  let hiddenCount = 0
  for (const action of order) {
    if (isActionNode(action) && nodeKeyToType(action[0]) === NodeType.Hidden) {
      nodeMapping.set(action[0], inputLength + hiddenCount)
      hiddenCount++
    }
  }

  const outputNodes = Array.from(genome.outputs.values())
  outputNodes.sort((a, b) => a.id - b.id)
  const offset = inputLength + hiddenCount
  const outputs: number[] = []
  const outputIndexByNode = new Map<NodeKey, number>()
  for (const [i, node] of outputNodes.entries()) {
    const nodeKey = toNodeKey(NodeType.Output, node.id)
    outputs.push(i + offset)
    nodeMapping.set(nodeKey, i + offset)
    outputIndexByNode.set(nodeKey, i)
  }

  const outputActivationSpec = genome.genomeOptions.standaloneOutputActivation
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
      const [node] = action
      const phenotypeNode = genome.getNodeByKey(node) as CPPNNode
      const outputIndex = outputIndexByNode.get(node)
      actions[i] = [
        PhenotypeActionType.Activation,
        nodeMapping.get(node) as number,
        phenotypeNode.bias,
        outputIndex == null || outputActivationSpec == null
          ? phenotypeNode.activation
          : resolveOutputActivation(outputActivationSpec, outputIndex),
      ]
    }
  }

  return {
    length: offset + outputs.length,
    inputs,
    outputs,
    actions,
    ...(outputActivationSpec == null || typeof outputActivationSpec === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            outputActivationSpec,
            outputs.length
          ),
        }),
  }
}
