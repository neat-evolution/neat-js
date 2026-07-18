import type { GenomeUpdate } from '../GenomeUpdate.js'
import type {
  OwnedGradient,
  OwnedParameterValue,
  ParameterId,
  ParameterOwnerId,
} from '../TrainableParameter.js'
import type { Phenotype } from './Phenotype.js'
import type { PhenotypeAction } from './PhenotypeAction.js'

export interface GenomeUpdateSource {
  algorithm: string
  revision: number
}

export interface DirectPhenotypeParameterOwnership {
  kind: 'direct'
  ownerId: ParameterOwnerId
  /** Action-aligned stable IDs. Undefined entries are immutable actions. */
  parameterIds?: readonly (ParameterId | undefined)[]
  updateSource?: GenomeUpdateSource
  /** Rebuild a detached learned genome through its ordinary phenotype factory. */
  adapter?: DirectParameterAdapter
}

export interface DirectParameterAdapter {
  createRedevelopedPhenotype(update: GenomeUpdate): Phenotype
}

export interface IndirectParameterAdapter {
  /** Complete, fixed generator-parameter manifest for this topology epoch. */
  getOwnedParameters(): OwnedParameterValue[]
  /** Reduce executable substrate gradients into stable generator-owner IDs. */
  reduceGradients(substrateGradients: Float64Array): OwnedGradient[]
  /** Apply an owned gradient proposal and return the regenerated substrate. */
  applyOwnedGradients(
    gradients: readonly OwnedGradient[],
    learningRate: number
  ): PhenotypeAction[]
  createGenomeUpdate(): GenomeUpdate
  /** Fully redevelop the current learned generator on a detached genome. */
  createRedevelopedPhenotype(): {
    phenotype: Phenotype
    update: GenomeUpdate
  }
  getDevelopmentMetrics?(): IndirectDevelopmentMetrics
}

export interface IndirectDevelopmentMetrics {
  /** Applied generator revision within the current topology epoch. */
  generatorVersion: number
  /** Generator revision represented by the live numeric substrate buffers. */
  materializedVersion: number
  /** Initial numeric materialization performed during full development. */
  initialMaterializationCount: number
  numericRefreshCount: number
  /** Updates that reused already-current numeric buffers. */
  numericRefreshCacheHitCount: number
  zeroGradientUpdateCount: number
  zeroDisplacementUpdateCount: number
  /** Distinct generator owners represented by the fixed topology epoch. */
  totalOwnerCount?: number
  /** Distinct owners that received a nonzero proposal during the lifetime. */
  activeOwnerCount?: number
  /** Complete owned-parameter count for the fixed topology epoch. */
  ownedParameterCount?: number
  numericRefreshTimeMs?: number
}

export interface IndirectPhenotypeParameterOwnership {
  kind: 'indirect'
  updateSource?: GenomeUpdateSource
  adapter?: IndirectParameterAdapter
}

export interface InferenceOnlyPhenotypeParameterOwnership {
  kind: 'inference-only'
  reason: string
}

export type PhenotypeParameterOwnership =
  | DirectPhenotypeParameterOwnership
  | IndirectPhenotypeParameterOwnership
  | InferenceOnlyPhenotypeParameterOwnership

export const directPhenotypeParameterOwnership: DirectPhenotypeParameterOwnership =
  Object.freeze<DirectPhenotypeParameterOwnership>({
    kind: 'direct',
    ownerId: { kind: 'ephemeral-model', id: 'anonymous' },
  })

export const indirectPhenotypeParameterOwnership: IndirectPhenotypeParameterOwnership =
  Object.freeze({ kind: 'indirect' })

export function directGenomeParameterOwnership(
  algorithm: string,
  revision: number,
  parameterIds: readonly (ParameterId | undefined)[]
): DirectPhenotypeParameterOwnership {
  return {
    kind: 'direct',
    ownerId: { kind: 'direct-genome' },
    parameterIds,
    updateSource: { algorithm, revision },
  }
}

export function indirectGenomeParameterOwnership(
  algorithm: string,
  revision: number
): IndirectPhenotypeParameterOwnership {
  return {
    kind: 'indirect',
    updateSource: { algorithm, revision },
  }
}

export function inferenceOnlyPhenotypeParameterOwnership(
  reason: string
): InferenceOnlyPhenotypeParameterOwnership {
  if (reason.length === 0) {
    throw new Error('Inference-only parameter ownership requires a reason')
  }
  return Object.freeze({ kind: 'inference-only', reason })
}
