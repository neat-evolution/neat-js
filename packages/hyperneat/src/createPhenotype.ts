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
import {
  createExecutor,
  createTrainableExecutor,
  type TrainableExecutor,
} from '@neat-evolution/executor'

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

    // Lazy CPPN TrainableExecutor — only created on first backward call, cached for reuse
    let cppnTrainableExecutor: TrainableExecutor | undefined

    // Gradient averaging: divide lr by coordinate count so CPPN training rate
    // is independent of substrate size
    const coordinateCount = linkCoords.length + nodeCoords.length
    const cppnLrScale = coordinateCount > 0 ? 1 / coordinateCount : 1
    const baseCppnLr = genome.genomeOptions.cppnLearningRate

    // Pre-allocate error buffers for CPPN backward (avoid per-coordinate allocation)
    const linkError = new Float64Array(2) // [grad, 0] for weight output
    const nodeError = new Float64Array(2) // [0, grad] for bias output

    result.chainBackward = (gradients: Float64Array, lr: number): void => {
      if (cppnTrainableExecutor === undefined) {
        cppnTrainableExecutor = createTrainableExecutor(cppnPhenotype)
      }
      // Accumulate gradients across all coordinates, then apply one coherent update.
      // Use forwardInPlace when available — skips output allocation since only
      // internal state is needed for the subsequent accumulateBackward.
      const fwd =
        cppnTrainableExecutor.forwardInPlace != null
          ? (inputs: number[]) => {
              cppnTrainableExecutor?.forwardInPlace?.(inputs)
            }
          : (inputs: number[]) => {
              cppnTrainableExecutor?.forward(inputs)
            }
      cppnTrainableExecutor.zeroGradients()
      for (const lc of linkCoords) {
        const grad = gradients[lc.actionIndex]
        if (grad === undefined || grad === 0) continue
        fwd([lc.x0, lc.y0, lc.x1, lc.y1])
        linkError[0] = grad
        cppnTrainableExecutor.accumulateBackward(linkError)
      }
      for (const nc of nodeCoords) {
        const grad = gradients[nc.actionIndex]
        if (grad === undefined || grad === 0) continue
        fwd([0.0, 0.0, nc.x, nc.y])
        nodeError[1] = grad
        cppnTrainableExecutor.accumulateBackward(nodeError)
      }
      cppnTrainableExecutor.applyGradients((baseCppnLr ?? lr) * cppnLrScale)
    }

    result.transformWriteback = (): WritebackPayload => {
      return (
        cppnTrainableExecutor?.getUpdatedActions() ?? {
          actions: cppnPhenotype.actions,
        }
      )
    }
  }

  return result
}
