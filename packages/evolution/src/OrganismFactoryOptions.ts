import type { ScoreRecord } from './ScoreRecord.ts'

export interface OrganismFactoryOptions {
  fitness: number | null
  adjustedFitness: number | null
  generation: number
  /** Only in a population with `heroes`. */
  record?: ScoreRecord | undefined
}
