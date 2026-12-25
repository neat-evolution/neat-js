import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'

import type { Population } from './Population.ts'

/** Options for `evolve()`, the plain loop. An `EvolutionSession` has its own. */
export interface EvolutionOptions<P extends Population<any> = Population<any>> {
  /** Stop after this many generations. 0 is no limit. */
  generations: number
  /** Start no new generation after this many seconds. 0 is no limit. */
  secondsLimit: number
  /** Stop when the best network is this many generations old. 0 is no limit. */
  patience: number
  /** Print progress every this many generations. 0 prints nothing. */
  logInterval: number
  /** Called after each generation was scored. The first one is 0. */
  afterEvaluate?: (population: P, generation: number) => void
  /** Makes a run repeatable. Random by default. */
  rng?: RNG
  signal?: AbortSignal
  telemetry?: MetricSink
}

export const defaultEvolutionOptions: EvolutionOptions = {
  generations: 100,
  secondsLimit: 0,
  patience: 0,
  logInterval: 10,
}
