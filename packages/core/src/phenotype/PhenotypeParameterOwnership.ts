import type { GenomeUpdate } from '../GenomeUpdate.js'
import type { ParameterId, ParameterOwnerId } from '../TrainableParameter.js'

export interface GenomeUpdateSource {
  algorithm: string
  revision: number
}

export interface DirectPhenotypeParameterOwnership {
  kind: 'direct'
  ownerId: ParameterOwnerId
  parameterIds?: readonly ParameterId[]
  updateSource?: GenomeUpdateSource
}

export interface IndirectPhenotypeParameterOwnership {
  kind: 'indirect'
  updateSource?: GenomeUpdateSource
  createGenomeUpdate?: () => GenomeUpdate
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
  parameterIds: readonly ParameterId[]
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
