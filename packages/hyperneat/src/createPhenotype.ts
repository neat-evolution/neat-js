import {
  Activation,
  createDirectGenomeUpdate,
  indirectGenomeParameterOwnership,
  inferenceOnlyPhenotypeParameterOwnership,
  type LinkCoord,
  type NodeCoord,
  type Phenotype,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
} from '@neat-evolution/core'
import {
  applyGenomeUpdate as applyCPPNGenomeUpdate,
  type CPPNContext,
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import {
  assertSynchronizedPhenotype,
  type CPPNExpressionConstraint,
  type CPPNTrainingController,
  createCPPNTrainingController,
  createExecutor,
  defaultCPPNTopologyBacktrackingOptions,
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
  const cppnLearningRateScale = genome.genomeOptions.cppnLearningRate ?? 1
  if (!Number.isFinite(cppnLearningRateScale) || cppnLearningRateScale < 0) {
    throw new RangeError('cppnLearningRate must be finite and non-negative')
  }
  const substrate = load(
    initConfig.inputs,
    initConfig.outputs,
    genome.genomeOptions
  )
  const actions: PhenotypeAction[] = []
  const linkCoords: LinkCoord[] | undefined = enableBackprop ? [] : undefined
  const nodeCoords: NodeCoord[] | undefined = enableBackprop ? [] : undefined
  const expressionConstraints: CPPNExpressionConstraint[] | undefined =
    enableBackprop ? [] : undefined
  let actionIndex = 0

  for (const action of substrate.actions) {
    if (isSubstrateLinkAction(action)) {
      const { from, to, x0, y0, x1, y1 } = action
      const [weight] = cppn.forward([x0, y0, x1, y1]) as [
        weight: number,
        bias: number,
      ]
      const expressed = Math.abs(weight) > genome.genomeOptions.weightThreshold
      expressionConstraints?.push({
        x0,
        y0,
        x1,
        y1,
        outputIndex: 0,
        threshold: genome.genomeOptions.weightThreshold,
        expressed,
      })
      if (expressed) {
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
    parameterOwnership: enableBackprop
      ? indirectGenomeParameterOwnership(
          '@neat-evolution/hyperneat',
          genome.revision
        )
      : inferenceOnlyPhenotypeParameterOwnership(
          'HyperNEAT requires enableBackprop for generator ownership metadata'
        ),
    ...(typeof genome.genomeOptions.outputActivation === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            genome.genomeOptions.outputActivation,
            substrate.outputs.length
          ),
        }),
  }

  // Backprop infrastructure — only when enableBackprop is true
  if (
    enableBackprop &&
    linkCoords != null &&
    nodeCoords != null &&
    expressionConstraints != null
  ) {
    result.coordinateMap = { linkCoords, nodeCoords, cppnPhenotype }
    let controller: CPPNTrainingController | undefined
    const cppnOwnership = cppnPhenotype.parameterOwnership
    if (cppnOwnership.kind !== 'direct') {
      throw new Error('HyperNEAT root CPPN does not expose parameter IDs')
    }
    const createUpdate = (generatorActions: PhenotypeAction[]) =>
      createDirectGenomeUpdate(
        {
          length: cppnPhenotype.length,
          inputs: cppnPhenotype.inputs,
          outputs: cppnPhenotype.outputs,
          actions: generatorActions,
        },
        '@neat-evolution/hyperneat',
        genome.revision,
        { kind: 'root-cppn' },
        cppnOwnership.parameterIds
      )
    const getController = (): CPPNTrainingController => {
      controller ??= createCPPNTrainingController(
        cppnPhenotype,
        actions,
        linkCoords,
        nodeCoords,
        undefined,
        {
          expressionConstraints,
          topologyBacktracking: {
            ...defaultCPPNTopologyBacktrackingOptions,
          },
        }
      )
      return controller
    }

    if (result.parameterOwnership.kind !== 'indirect') {
      throw new Error('Expected HyperNEAT indirect parameter ownership')
    }
    result.parameterOwnership.adapter = {
      reduceGradients(gradients) {
        return getController()
          .reduceGradients(gradients)
          .map(({ parameterId, value }) => ({
            ownerId: { kind: 'root-cppn' },
            parameterId,
            value,
          }))
      },
      applyOwnedGradients(gradients, learningRate) {
        return getController().applyOwnedGradients(
          gradients.map(({ ownerId, parameterId, value }) => {
            if (ownerId.kind !== 'root-cppn') {
              throw new Error(
                `HyperNEAT cannot apply gradients owned by ${ownerId.kind}`
              )
            }
            return {
              ownerId: cppnOwnership.ownerId,
              parameterId,
              value,
            }
          }),
          learningRate * cppnLearningRateScale
        )
      },
      createGenomeUpdate() {
        const update = createUpdate(
          controller?.getParameterActions() ?? cppnPhenotype.actions
        )
        if (controller != null) {
          const candidate = genome.clone()
          applyCPPNGenomeUpdate(
            candidate as unknown as CPPNGenome<CPPNGenomeOptions>,
            update,
            '@neat-evolution/hyperneat',
            { kind: 'root-cppn' }
          )
          assertSynchronizedPhenotype(
            controller.getSubstrateActions(),
            createPhenotype(candidate),
            'HyperNEAT'
          )
        }
        return update
      },
    }
  }

  return result
}
