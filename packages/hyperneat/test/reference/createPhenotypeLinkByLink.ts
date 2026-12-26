// The simple way to make a HyperNEAT network: run the whole CPPN for each link.
// The tests compare the networks of `createPhenotype` with these, to the last bit.
import {
  Activation,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivation,
  resolveOutputActivationGroups,
} from '@neat-evolution/core'
import {
  type CPPNContext,
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'
import { createExecutor } from '@neat-evolution/executor'

import type { HyperNEATGenomeOptions } from '../../src/HyperNEATGenomeOptions.ts'
import { load } from '../../src/substrate/load.ts'
import { isSubstrateLinkAction } from '../../src/SubstrateAction.ts'

/** A painted weight that is not above this makes no link. */
const SMALLEST_WEIGHT = 0.1

export const createPhenotypeLinkByLink: PhenotypeFactory<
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
  const substrate = load(
    initConfig.inputs,
    initConfig.outputs,
    genome.genomeOptions
  )
  const paint = (x0: number, y0: number, x1: number, y1: number) =>
    cppn.forward([x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0)])
  // The weights of the layers come first.
  const biasOutput = cppnPhenotype.outputs.length - 1
  const actions: PhenotypeAction[] = []

  for (const action of substrate.actions) {
    if (isSubstrateLinkAction(action)) {
      const { from, to, pair, x0, y0, x1, y1 } = action
      const weight = paint(x0, y0, x1, y1)[pair] as number
      if (Math.abs(weight) > SMALLEST_WEIGHT) {
        actions.push([PhenotypeActionType.Link, from, to, weight])
      }
    } else {
      const { node, x, y } = action
      const isInput = substrate.inputs.includes(node)
      const bias = isInput ? 0 : (paint(0, 0, x, y)[biasOutput] as number)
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
      actions.push([PhenotypeActionType.Activation, node, bias, activation])
    }
  }

  return {
    length: substrate.length,
    inputs: [...substrate.inputs],
    outputs: [...substrate.outputs],
    actions,
    ...(typeof genome.genomeOptions.outputActivation === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            genome.genomeOptions.outputActivation,
            substrate.outputs.length
          ),
        }),
  }
}
