import {
  isActionEdge,
  isActionNode,
  NodeType,
  nodeKeyToType,
  toLinkKey,
  type WritebackPayload,
} from '@neat-evolution/core'
import type { CPPNGenome, CPPNGenomeOptions } from '@neat-evolution/cppn'
import { writeBackWeights as writeCPPNWeights } from '@neat-evolution/cppn'

import type { DESHyperNEATGenome } from './DESHyperNEATGenome.js'

export const writeBackWeights = (
  genome: DESHyperNEATGenome,
  payload: WritebackPayload
): void => {
  if (payload.auxiliary != null && payload.auxiliary.length > 0) {
    const auxiliaryMap = new Map(payload.auxiliary)
    const order = genome.connections.sortTopologically()
    const useBias = genome.genomeOptions.useBias === true
    let subKey = 0
    for (const action of order) {
      if (isActionEdge(action)) {
        const [sourceKey, targetKey] = action
        const subActions = auxiliaryMap.get(subKey)
        if (subActions != null) {
          const subCPPN = genome.getLinkCPPN(sourceKey, targetKey)
          if (subCPPN != null) {
            writeCPPNWeights(
              subCPPN as CPPNGenome<CPPNGenomeOptions>,
              subActions
            )
          }
        }
        subKey++
      } else if (isActionNode(action)) {
        const [nodeKey] = action
        const depth = genome.getDepth(nodeKey)
        const nodeType = nodeKeyToType(nodeKey)
        const ownsDevelopedBias =
          useBias &&
          (nodeType !== NodeType.Input || (depth != null && depth > 0))
        if ((depth != null && depth > 0) || ownsDevelopedBias) {
          const subActions = auxiliaryMap.get(subKey)
          if (subActions != null) {
            const subCPPN = genome.getNodeCPPN(nodeKey)
            if (subCPPN != null) {
              writeCPPNWeights(
                subCPPN as CPPNGenome<CPPNGenomeOptions>,
                subActions
              )
            }
          }
          subKey++
        }
      }
    }
  }

  if (payload.nodeBiasDeltas != null) {
    for (const [nodeKey, delta] of payload.nodeBiasDeltas) {
      const node = genome.getNodeByKey(nodeKey)
      if (node != null) node.bias += delta
    }
  }

  if (payload.topologyLinkWeightDeltas != null) {
    for (const [
      fromNodeKey,
      toNodeKey,
      delta,
    ] of payload.topologyLinkWeightDeltas) {
      const link = genome.links.get(toLinkKey(fromNodeKey, toNodeKey))
      if (link != null) {
        link.weight += delta
        genome.connections.setEdge(fromNodeKey, toNodeKey, link.weight)
      }
    }
  }
}
