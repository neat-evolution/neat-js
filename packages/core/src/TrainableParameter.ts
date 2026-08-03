import type { NodeKey } from './node/nodeRefToKey.js'

export type ComponentParameterOwnerId =
  | { kind: 'ephemeral-model'; id: string }
  | { kind: 'direct-genome' }
  | { kind: 'root-cppn' }
  | {
      kind: 'des-link-cppn'
      fromNodeKey: NodeKey
      toNodeKey: NodeKey
    }
  | { kind: 'des-node-cppn'; nodeKey: NodeKey }
  | {
      kind: 'des-topology-link'
      fromNodeKey: NodeKey
      toNodeKey: NodeKey
    }
  | { kind: 'des-topology-node'; nodeKey: NodeKey }

export type ParameterOwnerId =
  | ComponentParameterOwnerId
  | {
      kind: 'composite-component'
      componentKey: string
      ownerId: ComponentParameterOwnerId
    }

export type ParameterId =
  | {
      kind: 'link-weight'
      fromNodeKey: NodeKey
      toNodeKey: NodeKey
    }
  | { kind: 'node-bias'; nodeKey: NodeKey }
  | { kind: 'owner-scalar'; name: 'weight' | 'bias' }

export type ParameterRole = 'weight' | 'bias'

/** Semantic role without depending on serialized identity strings. */
export function parameterRole(parameterId: ParameterId): ParameterRole {
  switch (parameterId.kind) {
    case 'link-weight':
      return 'weight'
    case 'node-bias':
      return 'bias'
    case 'owner-scalar':
      return parameterId.name
  }
}

export interface OwnedGradient {
  ownerId: ParameterOwnerId
  parameterId: ParameterId
  value: number
}

export interface OwnedParameterValue {
  ownerId: ParameterOwnerId
  parameterId: ParameterId
  value: number
}

export function parameterOwnerKey(ownerId: ParameterOwnerId): string {
  switch (ownerId.kind) {
    case 'ephemeral-model':
      return `ephemeral-model:${ownerId.id}`
    case 'direct-genome':
      return 'direct-genome'
    case 'root-cppn':
      return 'root-cppn'
    case 'des-link-cppn':
      return `des-link-cppn:${ownerId.fromNodeKey}:${ownerId.toNodeKey}`
    case 'des-node-cppn':
      return `des-node-cppn:${ownerId.nodeKey}`
    case 'des-topology-link':
      return `des-topology-link:${ownerId.fromNodeKey}:${ownerId.toNodeKey}`
    case 'des-topology-node':
      return `des-topology-node:${ownerId.nodeKey}`
    case 'composite-component':
      return `composite-component:${ownerId.componentKey}/${parameterOwnerKey(ownerId.ownerId)}`
  }
}

export function compositeParameterOwner(
  componentKey: string,
  ownerId: ComponentParameterOwnerId
): ParameterOwnerId {
  if (componentKey.length === 0) {
    throw new Error('Composite parameter owner requires a component key')
  }
  return { kind: 'composite-component', componentKey, ownerId }
}

export function parameterKey(parameterId: ParameterId): string {
  switch (parameterId.kind) {
    case 'link-weight':
      return `link-weight:${parameterId.fromNodeKey}:${parameterId.toNodeKey}`
    case 'node-bias':
      return `node-bias:${parameterId.nodeKey}`
    case 'owner-scalar':
      return `owner-scalar:${parameterId.name}`
  }
}

export function ownedParameterKey(
  ownerId: ParameterOwnerId,
  parameterId: ParameterId
): string {
  return `${parameterOwnerKey(ownerId)}/${parameterKey(parameterId)}`
}

export function normalizeOwnedGradients(
  gradients: readonly OwnedGradient[]
): OwnedGradient[] {
  return normalizeOwnedValues(gradients, 'gradient')
}

export function normalizeOwnedParameterValues(
  values: readonly OwnedParameterValue[]
): OwnedParameterValue[] {
  return normalizeOwnedValues(values, 'parameter value')
}

export function ownedParameterSetSignature(
  values: readonly Pick<OwnedParameterValue, 'ownerId' | 'parameterId'>[]
): string {
  const keys = values.map(({ ownerId, parameterId }) =>
    ownedParameterKey(ownerId, parameterId)
  )
  keys.sort((left, right) => left.localeCompare(right))
  for (let index = 1; index < keys.length; index++) {
    if (keys[index - 1] === keys[index]) {
      throw new Error(`Duplicate owned parameter ${keys[index]}`)
    }
  }
  return `owned-parameters/v1\n${keys.join('\n')}`
}

/** Deterministic fingerprint of both owned identities and their exact values. */
export function ownedParameterContentSignature(
  values: readonly OwnedParameterValue[]
): string {
  const normalized = normalizeOwnedParameterValues(values)
  let hash = 0x811c9dc5
  for (const parameter of normalized) {
    const identity = `${ownedParameterKey(parameter.ownerId, parameter.parameterId)}=${numberIdentity(parameter.value)}`
    for (let index = 0; index < identity.length; index++) {
      hash = Math.imul(hash ^ identity.charCodeAt(index), 0x01000193)
    }
    hash = Math.imul(hash ^ 10, 0x01000193)
  }
  return `owned-parameter-content/v1:${(hash >>> 0).toString(16).padStart(8, '0')}`
}

function numberIdentity(value: number): string {
  const view = new DataView(new ArrayBuffer(8))
  view.setFloat64(0, value, false)
  return `${view.getUint32(0, false).toString(16).padStart(8, '0')}${view
    .getUint32(4, false)
    .toString(16)
    .padStart(8, '0')}`
}

function normalizeOwnedValues<T extends OwnedParameterValue>(
  values: readonly T[],
  valueKind: 'gradient' | 'parameter value'
): T[] {
  const keyed = values.map((value) => {
    if (!Number.isFinite(value.value)) {
      throw new Error(
        `Owned ${valueKind} for ${ownedParameterKey(value.ownerId, value.parameterId)} must be finite`
      )
    }
    return {
      key: ownedParameterKey(value.ownerId, value.parameterId),
      value,
    }
  })
  keyed.sort((left, right) => left.key.localeCompare(right.key))
  for (let index = 1; index < keyed.length; index++) {
    if (keyed[index - 1]?.key === keyed[index]?.key) {
      throw new Error(`Duplicate owned ${valueKind} ${keyed[index]?.key}`)
    }
  }
  return keyed.map(({ value }) => value)
}
