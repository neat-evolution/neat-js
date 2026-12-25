import {
  CART_POLE_STABILITY_TEST_FITNESS,
  type CartPoleFitnessProfile,
  type CartPoleStartProfile,
} from './CartPole.ts'
import {
  type CartPoleOracleCompletedResult,
  type CartPoleOracleResult,
  runCartPoleOracleMatrix,
} from './cartPoleOracle.ts'

export const CART_POLE_ACCEPTANCE_SEEDS = [
  'project-11-cartpole-0',
  'project-11-cartpole-1',
  'project-11-cartpole-2',
  'project-11-cartpole-3',
  'project-11-cartpole-4',
  'project-11-cartpole-5',
] as const

export const CART_POLE_ACCEPTANCE_MINIMUM_SOLVE_RATE = 5 / 6
export const CART_POLE_ACCEPTANCE_MINIMUM_RANDOM_MARGIN = 0.2
/**
 * CartPole is easy, so a broken setting shows in how long a run takes and not in whether it gets there.
 * With mutation of weights turned off, 31 of 32 runs still got there, but in generation 22 on average
 * instead of 7. Without this limit the gate would not have noticed.
 */
export const CART_POLE_ACCEPTANCE_MAXIMUM_MEAN_GENERATION = 10

export interface CartPoleAcceptanceOptions {
  seeds?: readonly string[]
  iterations?: number
  populationSize?: number
  episodes?: number
  testEpisodes?: number
  validationEpisodes?: number
  fitnessProfile?: CartPoleFitnessProfile
  startProfile?: CartPoleStartProfile
  threadCount?: number
}

export interface CartPoleAcceptanceSummary {
  results: CartPoleOracleResult[]
  completedRuns: number
  solvedRuns: number
  solveRate: number
  meanTestFitness: number
  minimumTestFitness: number
  meanTestSurvivalReturn: number
  minimumTestSurvivalReturn: number
  meanTestV1Return: number
  minimumTestV1Return: number
  meanTestRandomBaselineFitness: number
  minimumTestRandomMargin: number
  meanSolvedGeneration: number
  maximumSolvedGeneration: number
  meanTimeToSolveMs: number
  elapsedMs: number
  passed: boolean
}

export async function runCartPoleAcceptance(
  options: CartPoleAcceptanceOptions = {}
): Promise<CartPoleAcceptanceSummary> {
  const seeds = options.seeds ?? CART_POLE_ACCEPTANCE_SEEDS
  if (seeds.length === 0) {
    throw new Error('CartPole acceptance requires at least one seed')
  }
  const startedAt = performance.now()
  const results: CartPoleOracleResult[] = []
  for (const seed of seeds) {
    const seedResults = await runCartPoleOracleMatrix({
      algorithms: ['NEAT'],
      seed,
      iterations: options.iterations ?? 100,
      populationSize: options.populationSize ?? 100,
      episodes: options.episodes ?? 100,
      testEpisodes: options.testEpisodes ?? 1_000,
      validationEpisodes: options.validationEpisodes ?? 1_000,
      fitnessProfile: options.fitnessProfile ?? 'stability',
      startProfile: options.startProfile ?? 'wide',
      ...(options.threadCount == null
        ? {}
        : { threadCount: options.threadCount }),
    })
    const result = seedResults[0]
    if (result === undefined) {
      throw new Error(`CartPole acceptance produced no result for ${seed}`)
    }
    results.push(result)
  }
  return summarizeCartPoleAcceptance(results, performance.now() - startedAt)
}

export function summarizeCartPoleAcceptance(
  results: readonly CartPoleOracleResult[],
  elapsedMs = 0
): CartPoleAcceptanceSummary {
  if (results.length === 0) {
    throw new Error('CartPole acceptance requires at least one result')
  }
  const completed = results.filter(
    (result): result is CartPoleOracleCompletedResult =>
      result.status === 'completed'
  )
  const solvedRuns = completed.filter(
    (result) => result.reachedTarget && result.testSolved
  ).length
  const testFitnesses = completed.map((result) => result.testFitness)
  const testSurvivalReturns = completed.map(
    (result) => result.testSurvivalReturn
  )
  const testRandomFitnesses = completed.map(
    (result) => result.testRandomBaselineFitness
  )
  const testV1Returns = completed.map((result) => result.testV1Return)
  const testRandomMargins = completed.map(
    (result) => result.testFitness - result.testRandomBaselineFitness
  )
  const solvedGenerations = completed.flatMap((result) =>
    result.firstTargetGeneration == null ? [] : [result.firstTargetGeneration]
  )
  const solveTimes = completed.flatMap((result) =>
    result.timeToTargetMs == null ? [] : [result.timeToTargetMs]
  )
  const meanTestFitness = mean(testFitnesses)
  const minimumTestFitness = minimum(testFitnesses)
  const meanTestSurvivalReturn = mean(testSurvivalReturns)
  const minimumTestSurvivalReturn = minimum(testSurvivalReturns)
  const meanTestRandomBaselineFitness = mean(testRandomFitnesses)
  const meanTestV1Return = mean(testV1Returns)
  const minimumTestV1Return = minimum(testV1Returns)
  const minimumTestRandomMargin = minimum(testRandomMargins)
  const meanSolvedGeneration = mean(solvedGenerations)
  const maximumSolvedGeneration = maximum(solvedGenerations)
  const meanTimeToSolveMs = mean(solveTimes)
  const solveRate = solvedRuns / results.length
  const passed =
    completed.length === results.length &&
    solveRate >= CART_POLE_ACCEPTANCE_MINIMUM_SOLVE_RATE &&
    meanTestFitness >= CART_POLE_STABILITY_TEST_FITNESS &&
    minimumTestRandomMargin >= CART_POLE_ACCEPTANCE_MINIMUM_RANDOM_MARGIN &&
    meanSolvedGeneration <= CART_POLE_ACCEPTANCE_MAXIMUM_MEAN_GENERATION

  return {
    results: [...results],
    completedRuns: completed.length,
    solvedRuns,
    solveRate,
    meanTestFitness,
    minimumTestFitness,
    meanTestSurvivalReturn,
    minimumTestSurvivalReturn,
    meanTestV1Return,
    minimumTestV1Return,
    meanTestRandomBaselineFitness,
    minimumTestRandomMargin,
    meanSolvedGeneration,
    maximumSolvedGeneration,
    meanTimeToSolveMs,
    elapsedMs,
    passed,
  }
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function minimum(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.min(...values)
}

function maximum(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.max(...values)
}
