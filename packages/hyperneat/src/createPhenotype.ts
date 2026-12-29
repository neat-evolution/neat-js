import {
  type Activation,
  type PhenotypeAction,
  PhenotypeActionType,
  type PhenotypeFactory,
  resolveOutputActivationGroups,
} from '@neat-evolution/core'
import {
  type CPPNContext,
  type CPPNGenome,
  type CPPNGenomeOptions,
  createPhenotype as createCPPNPhenotype,
} from '@neat-evolution/cppn'

import { createPainter } from './createPainter.ts'
import type { HyperNEATGenomeOptions } from './HyperNEATGenomeOptions.ts'
import { getPaintingPlan, type LinkBatch } from './planPainting.ts'

/** Default minimum absolute painted weight required to express a substrate link. */
const DEFAULT_WEIGHT_THRESHOLD = 0.1

export const createPhenotype: PhenotypeFactory<
  CPPNGenome<HyperNEATGenomeOptions>,
  CPPNContext<HyperNEATGenomeOptions>
> = (genome) => {
  const { outputActivation } = genome.genomeOptions
  const weightThreshold =
    genome.genomeOptions.weightThreshold ?? DEFAULT_WEIGHT_THRESHOLD
  const useLeo = genome.genomeOptions.useLeo === true
  const leoThreshold = genome.genomeOptions.leoThreshold ?? 0
  const paint = createPainter(
    createCPPNPhenotype(genome as unknown as CPPNGenome<CPPNGenomeOptions>)
  )
  const { substrate, activations, biases, links, leoOutput } = getPaintingPlan(
    genome.genomeOptions
  )

  // The inputs keep 0.
  const nodeBiases = new Float64Array(substrate.length)
  for (const batch of biases) {
    const painted = paint(batch)
    for (let i = 0; i < batch.size; i++) {
      const bias = painted[i] as number
      if (Number.isFinite(bias)) nodeBiases[batch.to[i] as number] = bias
    }
  }

  const actions: PhenotypeAction[] = []
  let node = 0
  const activateNodes = (end: number) => {
    for (; node < end; node++) {
      actions.push([
        PhenotypeActionType.Activation,
        node,
        nodeBiases[node] as number,
        activations[node] as Activation,
      ])
    }
  }
  for (const batch of links) {
    activateNodes(batch.nodesBefore)
    if (useLeo && leoOutput !== undefined) {
      const weights = paint(batch).slice(0, batch.size)
      const leoValues = paint({ ...batch, output: leoOutput })
      addLinksWithLeo(
        actions,
        batch,
        weights,
        weightThreshold,
        leoValues,
        leoThreshold
      )
    } else {
      addLinks(actions, batch, paint(batch), weightThreshold)
    }
  }
  activateNodes(substrate.length)

  return {
    length: substrate.length,
    inputs: [...substrate.inputs],
    outputs: [...substrate.outputs],
    actions,
    ...(typeof outputActivation === 'string'
      ? {}
      : {
          outputActivationGroups: resolveOutputActivationGroups(
            outputActivation,
            substrate.outputs.length
          ),
        }),
  }
}

const addLinks = (
  actions: PhenotypeAction[],
  { from, to, size }: LinkBatch,
  weights: Float64Array,
  weightThreshold: number
): void => {
  for (let i = 0; i < size; i++) {
    const weight = weights[i] as number
    if (Math.abs(weight) > weightThreshold && Number.isFinite(weight)) {
      actions.push([
        PhenotypeActionType.Link,
        from[i] as number,
        to[i] as number,
        weight,
      ])
    }
  }
}

const addLinksWithLeo = (
  actions: PhenotypeAction[],
  { from, to, size }: LinkBatch,
  weights: Float64Array,
  weightThreshold: number,
  leoValues: Float64Array,
  leoThreshold: number
): void => {
  for (let i = 0; i < size; i++) {
    const leo = leoValues[i] as number
    if (!Number.isFinite(leo) || leo <= leoThreshold) continue
    const weight = weights[i] as number
    if (Math.abs(weight) > weightThreshold && Number.isFinite(weight)) {
      actions.push([
        PhenotypeActionType.Link,
        from[i] as number,
        to[i] as number,
        weight,
      ])
    }
  }
}
