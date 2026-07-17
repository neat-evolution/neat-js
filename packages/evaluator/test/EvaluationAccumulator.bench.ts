import {
  type AnyGenome,
  createGenomeUpdate,
  type EvaluationOutcome,
  type EvaluationTelemetryRecord,
  type GenomeEntry,
} from '@neat-evolution/core'
import { bench, describe } from 'vitest'

import { EvaluationAccumulator } from '../src/EvaluationAccumulator.js'
import type { AnyAlgorithm } from '../src/types.js'

const POPULATION_SIZE = 256

interface BenchmarkGenome {
  clone(): BenchmarkGenome
}

const genomes = Array.from({ length: POPULATION_SIZE }, () => ({
  clone() {
    return { ...this }
  },
})) as BenchmarkGenome[]

const entries = genomes.map(
  (genome, index) => [0, index, genome as unknown as AnyGenome] as GenomeEntry
)
const fitnessOnly: EvaluationOutcome[] = entries.map((_, index) => ({
  fitness: index,
}))
const emptyUpdate = createGenomeUpdate({
  algorithm: 'benchmark',
  sourceRevision: 0,
  structuralSignature: 'benchmark',
  parameters: [],
})
const withWriteback: EvaluationOutcome[] = entries.map((_, index) => ({
  fitness: index,
  writeback: emptyUpdate,
}))
const algorithm = {
  applyGenomeUpdate() {
    // Measure transaction bookkeeping and clone preflight, independent of an
    // algorithm's already-benchmarked writeback implementation.
  },
} as unknown as AnyAlgorithm
const telemetry = new WeakMap<AnyGenome, readonly EvaluationTelemetryRecord[]>()

describe('evaluation transaction fixed-work overhead', () => {
  bench('stages and commits 256 Baldwinian results', () => {
    const accumulator = new EvaluationAccumulator(algorithm, entries, telemetry)
    accumulator.stage(entries, fitnessOnly)
    accumulator.commit()
  })

  bench('preflights and commits 256 Lamarckian results', () => {
    const accumulator = new EvaluationAccumulator(algorithm, entries, telemetry)
    accumulator.stage(entries, withWriteback)
    accumulator.commit()
  })
})
