import {
  normalizeOwnedParameterValues,
  type OwnedParameterValue,
  ownedParameterContentSignature,
  ownedParameterKey,
  ownedParameterSetSignature,
} from './TrainableParameter.js'

export const GENOME_UPDATE_VERSION = 2 as const

export interface GenomeUpdate {
  version: typeof GENOME_UPDATE_VERSION
  algorithm: string
  sourceRevision: number
  successorRevision: number
  structuralSignature: string
  parameterSignature: string
  sourceParameterContentSignature: string
  parameters: OwnedParameterValue[]
}

export interface CompositeGenomeUpdateComponent {
  key: string
  update: GenomeUpdate
}

/** One atomic inheritable update for every component of a composite organism. */
export interface CompositeGenomeUpdate extends GenomeUpdate {
  kind: 'composite-genome-update'
  compositeVersion: 1
  schemaSignature: string
  components: CompositeGenomeUpdateComponent[]
}

export interface CreateGenomeUpdateOptions {
  algorithm: string
  sourceRevision: number
  structuralSignature: string
  parameters: readonly OwnedParameterValue[]
  sourceParameterContentSignature?: string
}

export interface GenomeUpdateTarget {
  algorithm: string
  revision: number
  structuralSignature: string
  parameterSignature: string
  parameterContentSignature: string
}

/** Deterministic identity for the exact revisioned values in an update. */
export function genomeUpdateIdentity(update: GenomeUpdate): string {
  if (isCompositeGenomeUpdate(update)) {
    const componentIdentities = update.components.map(
      ({ key, update: component }) =>
        `${key}:${genomeUpdateIdentity(component)}`
    )
    return [
      'composite-genome-update/v1',
      `algorithm:${update.algorithm}`,
      `source:${update.sourceRevision}`,
      `successor:${update.successorRevision}`,
      `schema:${update.schemaSignature}`,
      ...componentIdentities,
    ].join('\n')
  }
  const parameters = normalizeOwnedParameterValues(update.parameters)
  const parts = [
    `version:${update.version}`,
    `algorithm:${update.algorithm}`,
    `source:${update.sourceRevision}`,
    `successor:${update.successorRevision}`,
    `structure:${update.structuralSignature}`,
    `parameter-set:${update.parameterSignature}`,
    `source-content:${update.sourceParameterContentSignature}`,
  ]
  for (const parameter of parameters) {
    parts.push(
      `${ownedParameterKey(parameter.ownerId, parameter.parameterId)}=${numberIdentity(parameter.value)}`
    )
  }
  return `genome-update/v2:${hashIdentityParts(parts)}`
}

export function createCompositeGenomeUpdate(options: {
  algorithm: string
  sourceRevision: number
  schemaSignature: string
  components: readonly CompositeGenomeUpdateComponent[]
}): CompositeGenomeUpdate {
  assertNonempty(options.schemaSignature, 'composite schema signature')
  if (options.components.length === 0) {
    throw new Error('Composite genome update requires at least one component')
  }
  const keys = new Set<string>()
  for (const component of options.components) {
    assertNonempty(component.key, 'component key')
    if (keys.has(component.key)) {
      throw new Error(`Duplicate composite genome update key: ${component.key}`)
    }
    keys.add(component.key)
  }
  const base = createGenomeUpdate({
    algorithm: options.algorithm,
    sourceRevision: options.sourceRevision,
    structuralSignature: options.schemaSignature,
    parameters: [],
  })
  return {
    ...base,
    kind: 'composite-genome-update',
    compositeVersion: 1,
    schemaSignature: options.schemaSignature,
    components: options.components.map(({ key, update }) => ({
      key,
      update: structuredClone(update),
    })),
  }
}

export function isCompositeGenomeUpdate(
  update: GenomeUpdate
): update is CompositeGenomeUpdate {
  return (
    'kind' in update &&
    update.kind === 'composite-genome-update' &&
    'compositeVersion' in update &&
    update.compositeVersion === 1 &&
    'schemaSignature' in update &&
    typeof update.schemaSignature === 'string' &&
    'components' in update &&
    Array.isArray(update.components)
  )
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
    sourceParameterContentSignature:
      options.sourceParameterContentSignature ??
      ownedParameterContentSignature(parameters),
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
  assertNonempty(
    update.sourceParameterContentSignature,
    'source parameter content signature'
  )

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
  if (
    update.sourceParameterContentSignature !== target.parameterContentSignature
  ) {
    throw new Error(
      'Genome update source parameter content does not match its target'
    )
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

function numberIdentity(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error('Genome update identity requires finite parameter values')
  }
  const view = new DataView(new ArrayBuffer(8))
  view.setFloat64(0, value, false)
  return `${view.getUint32(0, false).toString(16).padStart(8, '0')}${view
    .getUint32(4, false)
    .toString(16)
    .padStart(8, '0')}`
}

function hashIdentityParts(parts: readonly string[]): string {
  let left = 0x811c9dc5
  let right = 0x9e3779b9
  for (const part of parts) {
    for (let index = 0; index < part.length; index++) {
      const code = part.charCodeAt(index)
      left = Math.imul(left ^ code, 0x01000193)
      right = Math.imul(right ^ code, 0x85ebca6b)
    }
    left = Math.imul(left ^ 10, 0x01000193)
    right = Math.imul(right ^ 10, 0xc2b2ae35)
  }
  return `${(left >>> 0).toString(16).padStart(8, '0')}${(right >>> 0)
    .toString(16)
    .padStart(8, '0')}`
}
