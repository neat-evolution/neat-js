import {
  directGenomeParameterOwnership,
  isActionEdge,
  isActionNode,
  type NodeKey,
  NodeType,
  nodeKeyToType,
  type ParameterId,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
  toNodeKey,
} from '@neat-evolution/core'
import { applyGenomeUpdate } from './applyGenomeUpdate.js'
import type { CPPNContext } from './CPPNContext.js'
import type { CPPNGenome } from './CPPNGenome.js'
import type { CPPNGenomeOptions } from './CPPNGenomeOptions.js'
import type { CPPNNode } from './CPPNNode.js'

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

  let outputLength = genome.outputs.size
  if (genome.genomeOptions.padMissingOutputs) {
    outputLength = 0
    for (const node of genome.outputs.values()) {
      outputLength = Math.max(outputLength, node.id + 1)
    }
  }
  const outputs: number[] = new Array(outputLength)
  const offset = inputLength + hiddenCount
  if (genome.genomeOptions.padMissingOutputs) {
    for (let i = 0; i < outputLength; i++) {
      outputs[i] = i + offset
      nodeMapping.set(toNodeKey(NodeType.Output, i), i + offset)
    }
  } else {
    const outputNodes = Array.from(genome.outputs.values())
    outputNodes.sort((a, b) => a.id - b.id)
    let i = 0
    for (const node of outputNodes) {
      outputs[i] = i + offset
      nodeMapping.set(toNodeKey(NodeType.Output, node.id), i + offset)
      i++
    }
  }

  const outputIndexByNode = new Map<NodeKey, number>()
  if (genome.genomeOptions.padMissingOutputs) {
    for (let i = 0; i < outputLength; i++) {
      outputIndexByNode.set(toNodeKey(NodeType.Output, i), i)
    }
  } else {
    const outputNodes = Array.from(genome.outputs.values())
    outputNodes.sort((a, b) => a.id - b.id)
    for (let i = 0; i < outputNodes.length; i++) {
      const node = outputNodes[i]
      if (node != null) {
        outputIndexByNode.set(toNodeKey(NodeType.Output, node.id), i)
      }
    }
  }

  const outputActivationSpec = genome.genomeOptions.standaloneOutputActivation
  const actions: PhenotypeAction[] = new Array(order.length)
  const parameterIds: Array<ParameterId | undefined> = new Array(order.length)
  for (let i = 0; i < order.length; i++) {
    const action = order[i] as (typeof order)[number]
    if (isActionEdge(action)) {
      const [from, to, weight] = action
      parameterIds[i] = {
        kind: 'link-weight',
        fromNodeKey: from,
        toNodeKey: to,
      }
      actions[i] = [
        PhenotypeActionType.Link,
        nodeMapping.get(from) as number,
        nodeMapping.get(to) as number,
        weight,
      ]
    } else {
      const [node] = action
      if (nodeKeyToType(node) !== NodeType.Input) {
        parameterIds[i] = { kind: 'node-bias', nodeKey: node }
      }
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
    length: offset + outputLength,
    inputs,
    outputs,
    actions,
    parameterOwnership: {
      ...directGenomeParameterOwnership(
        '@neat-evolution/cppn',
        genome.revision,
        parameterIds
      ),
      adapter: {
        createRedevelopedPhenotype(update) {
          const candidate = genome.clone()
          applyGenomeUpdate(candidate, update)
          return createPhenotype(candidate)
        },
      },
    },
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
