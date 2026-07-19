import { describe, expect, test } from 'vitest'
import {
  NodeType,
  normalizeOwnedGradients,
  type OwnedGradient,
  ownedParameterKey,
  type ParameterOwnerId,
  parameterRole,
  toNodeKey,
} from '../src/index.js'

const input = toNodeKey(NodeType.Input, 0)
const hidden = toNodeKey(NodeType.Hidden, 2)
const output = toNodeKey(NodeType.Output, 0)

describe('trainable parameter identity', () => {
  test('classifies every parameter identity by semantic role', () => {
    expect(
      parameterRole({
        kind: 'link-weight',
        fromNodeKey: input,
        toNodeKey: output,
      })
    ).toBe('weight')
    expect(parameterRole({ kind: 'node-bias', nodeKey: output })).toBe('bias')
    expect(parameterRole({ kind: 'owner-scalar', name: 'weight' })).toBe(
      'weight'
    )
    expect(parameterRole({ kind: 'owner-scalar', name: 'bias' })).toBe('bias')
  })

  test('distinguishes stable direct and nested owners without traversal indexes', () => {
    const owners: ParameterOwnerId[] = [
      { kind: 'direct-genome' },
      { kind: 'root-cppn' },
      { kind: 'des-link-cppn', fromNodeKey: input, toNodeKey: hidden },
      { kind: 'des-node-cppn', nodeKey: output },
      { kind: 'des-topology-link', fromNodeKey: input, toNodeKey: hidden },
      { kind: 'des-topology-node', nodeKey: output },
    ]
    const keys = owners.map((ownerId) =>
      ownedParameterKey(ownerId, { kind: 'owner-scalar', name: 'weight' })
    )

    expect(new Set(keys).size).toBe(keys.length)
    expect(structuredClone(owners)).toEqual(owners)
  })

  test('orders gradients deterministically and rejects ambiguous values', () => {
    const gradients: OwnedGradient[] = [
      {
        ownerId: { kind: 'root-cppn' },
        parameterId: { kind: 'node-bias', nodeKey: output },
        value: 2,
      },
      {
        ownerId: { kind: 'root-cppn' },
        parameterId: {
          kind: 'link-weight',
          fromNodeKey: input,
          toNodeKey: output,
        },
        value: 1,
      },
    ]

    const normalized = normalizeOwnedGradients(gradients)
    expect(normalized.map(({ value }) => value)).toEqual([1, 2])
    expect(structuredClone(normalized)).toEqual(normalized)
    const firstGradient = gradients[0]
    if (firstGradient == null) {
      throw new Error('Expected a gradient fixture')
    }
    expect(() =>
      normalizeOwnedGradients([firstGradient, firstGradient])
    ).toThrow(/Duplicate owned gradient/)
    expect(() =>
      normalizeOwnedGradients([{ ...firstGradient, value: Number.NaN }])
    ).toThrow(/must be finite/)
  })
})
