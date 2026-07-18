import { describe, expect, test } from 'vitest'
import {
  createGenomeUpdate,
  type GenomeUpdate,
  genomeUpdateIdentity,
  type OwnedParameterValue,
  ownedParameterSetSignature,
  validateGenomeUpdate,
} from '../src/index.js'

const parameters: OwnedParameterValue[] = [
  {
    ownerId: { kind: 'direct-genome' },
    parameterId: { kind: 'node-bias', nodeKey: 2 },
    value: 0.5,
  },
  {
    ownerId: { kind: 'direct-genome' },
    parameterId: {
      kind: 'link-weight',
      fromNodeKey: 0,
      toNodeKey: 2,
    },
    value: 1.5,
  },
]

describe('GenomeUpdate', () => {
  test('is deterministic, structured-cloneable, and advances one revision', () => {
    const update = createGenomeUpdate({
      algorithm: '@neat-evolution/neat',
      sourceRevision: 4,
      structuralSignature: 'phenotype/v1\nlink:0:2\nnode:2',
      parameters,
    })

    expect(update.successorRevision).toBe(5)
    expect(update.parameters.map(({ value }) => value)).toEqual([1.5, 0.5])
    expect(structuredClone(update)).toEqual(update)
    expect(update.parameterSignature).toBe(
      ownedParameterSetSignature(parameters)
    )
  })

  test('rejects stale, foreign, malformed, and incomplete updates', () => {
    const update = createGenomeUpdate({
      algorithm: '@neat-evolution/neat',
      sourceRevision: 4,
      structuralSignature: 'structure',
      parameters,
    })
    const target = {
      algorithm: update.algorithm,
      revision: update.sourceRevision,
      structuralSignature: update.structuralSignature,
      parameterSignature: update.parameterSignature,
    }

    expect(() => validateGenomeUpdate(update, target)).not.toThrow()
    expect(() =>
      validateGenomeUpdate(update, { ...target, revision: 5 })
    ).toThrow(/Stale genome update/)
    expect(() =>
      validateGenomeUpdate(update, { ...target, algorithm: 'foreign' })
    ).toThrow(/not foreign/)
    expect(() =>
      validateGenomeUpdate(update, {
        ...target,
        structuralSignature: 'other',
      })
    ).toThrow(/structural signature/)

    const malformed = structuredClone(update) as GenomeUpdate
    malformed.successorRevision = update.sourceRevision + 2
    expect(() => validateGenomeUpdate(malformed, target)).toThrow(
      /exactly one revision/
    )

    const incomplete = structuredClone(update) as GenomeUpdate
    incomplete.parameters.pop()
    expect(() => validateGenomeUpdate(incomplete, target)).toThrow(
      /parameter signature/
    )
  })

  test('identifies exact candidate values deterministically', () => {
    const update = createGenomeUpdate({
      algorithm: '@neat-evolution/neat',
      sourceRevision: 4,
      structuralSignature: 'structure',
      parameters,
    })
    const reordered = createGenomeUpdate({
      algorithm: update.algorithm,
      sourceRevision: update.sourceRevision,
      structuralSignature: update.structuralSignature,
      parameters: [...parameters].reverse(),
    })
    const changed = structuredClone(update)
    const first = changed.parameters[0]
    if (first == null) throw new Error('Expected a parameter')
    first.value += 1

    expect(genomeUpdateIdentity(reordered)).toBe(genomeUpdateIdentity(update))
    expect(genomeUpdateIdentity(changed)).not.toBe(genomeUpdateIdentity(update))
  })
})
