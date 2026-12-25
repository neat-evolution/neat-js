import type { MetricSink } from '@neat-evolution/telemetry'
import type { RNG } from '@neat-evolution/utils'

import type { Organism } from './Organism.ts'
import type { Population } from './Population.ts'

export interface EvolutionOptions<
  P extends Population<any> = Population<any>,
  O extends Organism<any> = Organism<any>,
> {
  iterations: number
  initialMutations: number
  secondsLimit: number
  logInterval: number
  logTimeIntervalMs: number
  earlyStop: boolean
  earlyStopPatience: number
  earlyStopMinThreshold: number
  afterEvaluate?: (population: P, iteration: number) => void
  afterEvaluateInterval?: number
  handleNewBest?: (organism: O, iteration: number) => void
  afterEvolve?: (population: P, iteration: number) => void
  afterEvolveInterval?: number
  rng?: RNG
  signal?: AbortSignal
  telemetry?: MetricSink
  quiet?: boolean
}

export const defaultEvolutionOptions: EvolutionOptions<
  Population<any>,
  Organism<any>
> = {
  iterations: 100,
  initialMutations: 100,
  secondsLimit: 0,
  logInterval: 10,
  logTimeIntervalMs: 0,
  earlyStop: false,
  earlyStopPatience: 10,
  earlyStopMinThreshold: 0,
  afterEvaluateInterval: 1,
  afterEvolveInterval: 1,
}
