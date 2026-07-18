import type {
  AnyGenome,
  EvaluationTelemetryRecord,
  GenomeEntry,
} from '@neat-evolution/core'
import { createGenomeUpdate, genomeUpdateIdentity } from '@neat-evolution/core'
import { describe, expect, test, vi } from 'vitest'

import { EvaluationAccumulator } from '../src/EvaluationAccumulator.js'
import type { AnyAlgorithm } from '../src/types.js'

interface RecordingGenome {
  name: string
  isClone: boolean
  clone(): RecordingGenome
}

function createGenome(name: string): RecordingGenome {
  return {
    name,
    isClone: false,
    clone() {
      return {
        ...this,
        isClone: true,
      }
    },
  }
}

function asGenome(genome: RecordingGenome): AnyGenome {
  return genome as unknown as AnyGenome
}

function createHarness() {
  const first = createGenome('first')
  const second = createGenome('second')
  const entries: GenomeEntry[] = [
    [0, 0, asGenome(first)],
    [0, 1, asGenome(second)],
  ]
  const applyGenomeUpdate = vi.fn()
  const algorithm = { applyGenomeUpdate } as unknown as AnyAlgorithm
  const telemetry = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()
  const accumulator = new EvaluationAccumulator(algorithm, entries, telemetry)
  return { accumulator, entries, first, second, telemetry, applyGenomeUpdate }
}

const writeback = (key: number) =>
  createGenomeUpdate({
    algorithm: 'test',
    sourceRevision: 0,
    structuralSignature: `structure:${key}`,
    parameters: [],
  })

describe('EvaluationAccumulator', () => {
  test('commits writebacks once in population order after clone preflight', () => {
    const { accumulator, entries, first, second, applyGenomeUpdate } =
      createHarness()
    accumulator.stage(
      [entries[1] as GenomeEntry],
      [{ fitness: 2, writeback: writeback(2) }]
    )
    accumulator.stage(
      [entries[0] as GenomeEntry],
      [{ fitness: 1, writeback: writeback(1) }]
    )

    accumulator.commit()

    expect(
      applyGenomeUpdate.mock.calls.map(([genome]) => ({
        name: (genome as RecordingGenome).name,
        isClone: (genome as RecordingGenome).isClone,
      }))
    ).toEqual([
      { name: 'first', isClone: true },
      { name: 'second', isClone: true },
      { name: 'first', isClone: false },
      { name: 'second', isClone: false },
    ])
    expect(
      applyGenomeUpdate.mock.calls.filter(
        ([genome]) => genome === first || genome === second
      )
    ).toHaveLength(2)
  })

  test('rejects ambiguous duplicate Lamarckian updates before mutation', () => {
    const { accumulator, entries, applyGenomeUpdate } = createHarness()
    const firstEntry = entries[0]
    if (firstEntry == null) throw new Error('Missing fixture entry')
    accumulator.stage([firstEntry], [{ fitness: 1, writeback: writeback(1) }])

    expect(() =>
      accumulator.stage([firstEntry], [{ fitness: 2, writeback: writeback(2) }])
    ).toThrow('cannot be merged safely')
    accumulator.abort()
    expect(applyGenomeUpdate).not.toHaveBeenCalled()
  })

  test('rejects a writeback for a genome outside the transaction', () => {
    const { accumulator, applyGenomeUpdate } = createHarness()
    const outsider: GenomeEntry = [0, 2, asGenome(createGenome('outsider'))]

    expect(() =>
      accumulator.stage([outsider], [{ fitness: 3, writeback: writeback(3) }])
    ).toThrow('outside the evaluation transaction')
    accumulator.abort()
    expect(applyGenomeUpdate).not.toHaveBeenCalled()
  })

  test('publishes ordered telemetry only on commit and preserves it after abort', () => {
    const { accumulator, entries, first, telemetry } = createHarness()
    const firstEntry = entries[0]
    if (firstEntry == null) throw new Error('Missing fixture entry')
    const later = accumulator.beginEvaluation()
    const earlier = accumulator.beginEvaluation()
    accumulator.stage(
      [firstEntry],
      [{ fitness: 1, telemetry: { phase: 'later' } }],
      later
    )
    accumulator.stage(
      [firstEntry],
      [{ fitness: 2, telemetry: { phase: 'earlier' } }],
      earlier
    )

    expect(telemetry.get(asGenome(first))).toBeUndefined()
    accumulator.commit()
    expect(telemetry.get(asGenome(first))).toEqual([
      {
        evaluationIndex: 0,
        participantIndex: 0,
        values: { phase: 'later' },
      },
      {
        evaluationIndex: 1,
        participantIndex: 0,
        values: { phase: 'earlier' },
      },
    ])

    const retry = new EvaluationAccumulator(
      { applyGenomeUpdate: vi.fn() } as unknown as AnyAlgorithm,
      entries,
      telemetry
    )
    retry.stage([firstEntry], [{ fitness: 3, telemetry: { phase: 'aborted' } }])
    retry.abort()
    expect(telemetry.get(asGenome(first))?.at(-1)?.values).toEqual({
      phase: 'earlier',
    })
  })

  test('a preflight failure prevents every inherited genome mutation', () => {
    const { accumulator, entries, first, second, applyGenomeUpdate } =
      createHarness()
    applyGenomeUpdate.mockImplementation((genome: RecordingGenome) => {
      if (genome.isClone && genome.name === 'second') {
        throw new Error('invalid topology update')
      }
    })
    accumulator.stage(
      [entries[0] as GenomeEntry],
      [{ fitness: 1, writeback: writeback(1) }]
    )
    accumulator.stage(
      [entries[1] as GenomeEntry],
      [{ fitness: 2, writeback: writeback(2) }]
    )

    expect(() => accumulator.commit()).toThrow('invalid topology update')
    expect(
      applyGenomeUpdate.mock.calls.some(
        ([genome]) => genome === first || genome === second
      )
    ).toBe(false)
  })

  test('rejects fitness or writeback that does not match the learned candidate', () => {
    const { accumulator, entries } = createHarness()
    const firstEntry = entries[0]
    if (firstEntry == null) throw new Error('Missing fixture entry')
    const candidateUpdate = writeback(1)
    const learning = {
      onlineAdaptationScore: 2,
      redevelopedFinalScore: 3,
      candidateId: genomeUpdateIdentity(candidateUpdate),
      candidateUpdate,
    }

    expect(() =>
      accumulator.stage([firstEntry], [{ fitness: 2, learning }])
    ).toThrow('Canonical fitness must equal')
    expect(() =>
      accumulator.stage(
        [firstEntry],
        [{ fitness: 3, learning, writeback: writeback(2) }]
      )
    ).toThrow('writeback does not match')
  })
})
