import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import {
  ASTEROIDS_ACTION_COUNT,
  AsteroidsEnvironment,
  asteroidsReturnToFitness,
} from './AsteroidsEnvironment.js'
import type { AsteroidsPolicyEncoding } from './AsteroidsPolicyObservation.js'

export interface AsteroidsBaselineOptions {
  seed: string
  episodes: number
  maxEpisodeSteps: number
  frameSkip: number
  maxNoops: number
  phase?: 'validation' | 'test'
  fitnessNormalizerScore?: number
  observationEncoding?: AsteroidsPolicyEncoding
}

export interface AsteroidsBaselineResult {
  noopRawReturn: number
  randomRawReturn: number
  noopFitness: number
  randomFitness: number
}

/** Evaluate simple controls on the exact held-out game seed pack. */
export async function runAsteroidsBaselines(
  options: AsteroidsBaselineOptions
): Promise<AsteroidsBaselineResult> {
  const phase = options.phase ?? 'test'
  const environment = new AsteroidsEnvironment({
    episodes: options.episodes,
    maxEpisodeSteps: options.maxEpisodeSteps,
    frameSkip: options.frameSkip,
    maxNoops: options.maxNoops,
    seed: `${options.seed}:${phase}`,
    normalizeFitness: false,
    ...(options.observationEncoding == null
      ? {}
      : { observationEncoding: options.observationEncoding }),
  })
  const contextSeed = `${options.seed}:${phase}-policy`
  const noopRawReturn = await environment.evaluateAsync(
    createConstantActionExecutor(0),
    { rng: createRNG(contextSeed) }
  )
  const randomRawReturn = await environment.evaluateAsync(
    createRandomActionExecutor(`${options.seed}:random-policy`),
    { rng: createRNG(contextSeed) }
  )
  return {
    noopRawReturn,
    randomRawReturn,
    noopFitness: asteroidsReturnToFitness(
      noopRawReturn,
      options.fitnessNormalizerScore
    ),
    randomFitness: asteroidsReturnToFitness(
      randomRawReturn,
      options.fitnessNormalizerScore
    ),
  }
}

function createConstantActionExecutor(action: number): StaticExecutor {
  const output = oneHot(action)
  return {
    forward: () => output,
    forwardBatch: (batch) => batch.map(() => output),
  }
}

function createRandomActionExecutor(seed: string): StaticExecutor {
  const rng = createRNG(seed)
  const forward = (): Float64Array =>
    oneHot(rng.genIntRange(0, ASTEROIDS_ACTION_COUNT))
  return {
    forward,
    forwardBatch: (batch) => batch.map(forward),
  }
}

function oneHot(action: number): Float64Array {
  const output = new Float64Array(ASTEROIDS_ACTION_COUNT)
  output[action] = 1
  return output
}
