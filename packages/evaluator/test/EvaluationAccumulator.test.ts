import type {
  AnyGenome,
  EvaluationTelemetryRecord,
  GenomeEntry,
} from '@neat-evolution/core'
import { describe, expect, test } from 'vite-plus/test'

import { EvaluationAccumulator } from '../src/EvaluationAccumulator.js'

function createHarness() {
  const genome = {} as unknown as AnyGenome
  const entry: GenomeEntry = [3, 7, genome]
  const telemetry = new WeakMap<
    AnyGenome,
    readonly EvaluationTelemetryRecord[]
  >()
  return {
    accumulator: new EvaluationAccumulator(telemetry),
    entry,
    genome,
    telemetry,
  }
}

describe('EvaluationAccumulator', () => {
  test('correlates outcomes to their population position', () => {
    const { accumulator, entry } = createHarness()
    expect(accumulator.stage([entry], [{ fitness: 2 }])).toEqual([
      { speciesIndex: 3, organismIndex: 7, fitness: 2 },
    ])
  })

  test('rejects misaligned and non-finite outcomes', () => {
    const { accumulator, entry } = createHarness()
    expect(() => accumulator.stage([entry], [])).toThrow(
      'Expected 1 evaluation outcomes, received 0'
    )
    expect(() =>
      accumulator.stage([entry], [{ fitness: Number.POSITIVE_INFINITY }])
    ).toThrow('Fitness must be finite for species 3, organism 7')
  })

  test('publishes ordered telemetry only on commit and preserves it after abort', () => {
    const { accumulator, entry, genome, telemetry } = createHarness()
    const later = accumulator.beginEvaluation()
    const earlier = accumulator.beginEvaluation()
    accumulator.stage(
      [entry],
      [{ fitness: 1, telemetry: { phase: 'later' } }],
      later
    )
    accumulator.stage(
      [entry],
      [{ fitness: 2, telemetry: { phase: 'earlier' } }],
      earlier
    )

    expect(telemetry.get(genome)).toBeUndefined()
    accumulator.commit()
    expect(telemetry.get(genome)).toEqual([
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

    const retry = new EvaluationAccumulator(telemetry)
    retry.stage([entry], [{ fitness: 3, telemetry: { phase: 'aborted' } }])
    retry.abort()
    expect(telemetry.get(genome)?.at(-1)?.values).toEqual({
      phase: 'earlier',
    })
  })

  test('rejects work after it is closed', () => {
    const { accumulator, entry } = createHarness()
    accumulator.commit()
    expect(() => accumulator.stage([entry], [{ fitness: 1 }])).toThrow('closed')
    expect(() => accumulator.commit()).toThrow('closed')
  })
})
