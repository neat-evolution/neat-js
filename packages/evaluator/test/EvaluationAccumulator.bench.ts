import type {
  AnyGenome,
  EvaluationOutcome,
  EvaluationTelemetryRecord,
  GenomeEntry,
} from '@neat-evolution/core'
import { describe, test } from 'vite-plus/test'

import { EvaluationAccumulator } from '../src/EvaluationAccumulator.js'

const POPULATION_SIZE = 256

const entries = Array.from(
  { length: POPULATION_SIZE },
  (_, index): GenomeEntry => [0, index, {} as unknown as AnyGenome]
)
const fitnessOnly: EvaluationOutcome[] = entries.map((_, index) => ({
  fitness: index,
}))
const withTelemetry: EvaluationOutcome[] = entries.map((_, index) => ({
  fitness: index,
  telemetry: { index },
}))
const telemetry = new WeakMap<AnyGenome, readonly EvaluationTelemetryRecord[]>()

describe('evaluation transaction fixed-work overhead', () => {
  test('compares variants', async ({ bench }) => {
    await bench.compare(
      bench('stages and commits 256 results', () => {
        const accumulator = new EvaluationAccumulator(telemetry)
        accumulator.stage(entries, fitnessOnly)
        accumulator.commit()
      }),
      bench('stages and commits 256 results with telemetry', () => {
        const accumulator = new EvaluationAccumulator(telemetry)
        accumulator.stage(entries, withTelemetry)
        accumulator.commit()
      })
    )
  })
})
