import {
  Activation,
  type LinkCoord,
  type NodeCoord,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  type WritebackPayload,
} from '@neat-evolution/core'
import {
  type CPPNContext,
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import { createExecutor, projectCPPN } from '@neat-evolution/executor'

import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.js'
import { isSubstrateLinkAction } from './SubstrateAction.js'
import { load } from './substrate/load.js'

export const createPhenotype: PhenotypeFactory<
  CPPNGenome<HyperNEATGenomeOptions>,
  CPPNContext<HyperNEATGenomeOptions>
> = (genome) => {
  const cppnPhenotype = createCPPNPhenotype(
    genome as unknown as CPPNGenome<CPPNGenomeOptions>
  )
  const cppn = createExecutor(cppnPhenotype)
  const initConfig = genome.genomeOptions.initConfig
  if (initConfig == null) {
    throw new Error('initConfig is required')
  }
  const enableBackprop = genome.genomeOptions.enableBackprop === true
  const substrate = load(
    initConfig.inputs,
    initConfig.outputs,
    genome.genomeOptions
  )
  const actions: PhenotypeAction[] = []
  const linkCoords: LinkCoord[] | undefined = enableBackprop ? [] : undefined
  const nodeCoords: NodeCoord[] | undefined = enableBackprop ? [] : undefined
  let actionIndex = 0

  for (const action of substrate.actions) {
    if (isSubstrateLinkAction(action)) {
      const { from, to, x0, y0, x1, y1 } = action
      const [weight] = cppn.forward([x0, y0, x1, y1]) as [
        weight: number,
        bias: number,
      ]
      if (Math.abs(weight) > genome.genomeOptions.weightThreshold) {
        if (linkCoords != null) {
          linkCoords.push({ actionIndex, x0, y0, x1, y1 })
        }
        actions.push([PhenotypeActionType.Link, from, to, weight])
        actionIndex++
      }
    } else {
      const { node, x, y } = action
      const isInput = substrate.inputs.includes(node)
      const bias = isInput ? 0 : (cppn.forward([0.0, 0.0, x, y])[1] as number)
      let activation: Activation
      if (isInput) {
        activation = Activation.None
      } else {
        const outputIndex = substrate.outputs.indexOf(node)
        if (outputIndex >= 0) {
          activation = resolveOutputActivation(
            genome.genomeOptions.outputActivation,
            outputIndex
          )
        } else {
          activation = genome.genomeOptions.hiddenActivation
        }
      }
      if (nodeCoords != null && !isInput) {
        nodeCoords.push({ actionIndex, x, y })
      }
      actions.push([PhenotypeActionType.Activation, node, bias, activation])
      actionIndex++
    }
  }

  const result: Phenotype = {
    length: substrate.length,
    inputs: [...substrate.inputs],
    outputs: [...substrate.outputs],
    actions,
  }

  // Backprop infrastructure — only when enableBackprop is true
  if (enableBackprop && linkCoords != null && nodeCoords != null) {
    result.coordinateMap = { linkCoords, nodeCoords, cppnPhenotype }
    let backwardVersion = 0
    let projectedVersion = -1
    let substrateLearningRate = 0
    let projectedPayload: WritebackPayload | undefined

    // Substrate parameters train locally during evaluation. The callback only
    // records the projection version and fallback learning rate.
    result.chainBackward = (_gradients, learningRate): void => {
      backwardVersion++
      substrateLearningRate = learningRate
    }

    result.transformWriteback = (trainedActions): WritebackPayload => {
      if (backwardVersion === 0) return { actions: cppnPhenotype.actions }
      if (projectedVersion !== backwardVersion || projectedPayload == null) {
        projectedPayload = projectCPPN(
          cppnPhenotype,
          linkCoords,
          nodeCoords,
          trainedActions,
          {
            learningRate:
              genome.genomeOptions.cppnLearningRate ?? substrateLearningRate,
            epochs: genome.genomeOptions.cppnProjectionEpochs ?? 100,
            tolerance: genome.genomeOptions.cppnProjectionTolerance ?? 1e-6,
          }
        )
        projectedVersion = backwardVersion
      }
      return projectedPayload
    }
  }

  return result
}
