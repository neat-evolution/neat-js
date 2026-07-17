import {
  normalizeOwnedParameterValues,
  type OwnedParameterValue,
  ownedParameterSetSignature,
} from './TrainableParameter.js'

export const GENOME_UPDATE_VERSION = 1 as const

export interface GenomeUpdate {
  version: typeof GENOME_UPDATE_VERSION
  algorithm: string
  sourceRevision: number
  successorRevision: number
  structuralSignature: string
  parameterSignature: string
  parameters: OwnedParameterValue[]
}

export interface CreateGenomeUpdateOptions {
  algorithm: string
  sourceRevision: number
  structuralSignature: string
  parameters: readonly OwnedParameterValue[]
}

export interface GenomeUpdateTarget {
  algorithm: string
  revision: number
  structuralSignature: string
  parameterSignature: string
}

export function createGenomeUpdate(
  options: CreateGenomeUpdateOptions
): GenomeUpdate {
  assertNonempty(options.algorithm, 'algorithm')
  assertRevision(options.sourceRevision, 'source revision')
  assertNonempty(options.structuralSignature, 'structural signature')
  const parameters = normalizeOwnedParameterValues(options.parameters)
  return {
    version: GENOME_UPDATE_VERSION,
    algorithm: options.algorithm,
    sourceRevision: options.sourceRevision,
    successorRevision: options.sourceRevision + 1,
    structuralSignature: options.structuralSignature,
    parameterSignature: ownedParameterSetSignature(parameters),
    parameters,
  }
}

export function validateGenomeUpdate(
  update: GenomeUpdate,
  target: GenomeUpdateTarget
): void {
  if (update.version !== GENOME_UPDATE_VERSION) {
    throw new Error(
      `Unsupported genome update version ${String(update.version)}`
    )
  }
  assertNonempty(update.algorithm, 'algorithm')
  assertRevision(update.sourceRevision, 'source revision')
  assertRevision(update.successorRevision, 'successor revision')
  if (update.successorRevision !== update.sourceRevision + 1) {
    throw new Error('Genome update must advance exactly one revision')
  }
  assertNonempty(update.structuralSignature, 'structural signature')
  assertNonempty(update.parameterSignature, 'parameter signature')

  const parameters = normalizeOwnedParameterValues(update.parameters)
  const parameterSignature = ownedParameterSetSignature(parameters)
  if (parameterSignature !== update.parameterSignature) {
    throw new Error(
      'Genome update parameter signature does not match its values'
    )
  }
  if (update.algorithm !== target.algorithm) {
    throw new Error(
      `Genome update targets ${update.algorithm}, not ${target.algorithm}`
    )
  }
  if (update.sourceRevision !== target.revision) {
    throw new Error(
      `Stale genome update revision ${update.sourceRevision}; expected ${target.revision}`
    )
  }
  if (update.structuralSignature !== target.structuralSignature) {
    throw new Error(
      'Genome update structural signature does not match its target'
    )
  }
  if (update.parameterSignature !== target.parameterSignature) {
    throw new Error('Genome update parameter set does not match its target')
  }
}

function assertNonempty(value: string, name: string): void {
  if (value.length === 0) {
    throw new Error(`Genome update ${name} must not be empty`)
  }
}

function assertRevision(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Genome update ${name} must be a nonnegative safe integer`)
  }
}
