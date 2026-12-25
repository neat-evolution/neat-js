import type { EvaluationOutcome } from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { IndependentEvaluationSeeds } from '@neat-evolution/evaluation-schedule'
import type { StaticExecutor } from '@neat-evolution/executor'
import type { MetricSink } from '@neat-evolution/telemetry'
import { createRNG } from '@neat-evolution/utils'
import { type BoundContext, createBoundContext } from './createBoundContext.js'

function missing(method: string): Error {
  return new Error(
    `The environment has isAsync set but does not implement ${method}`
  )
}

function first<T>(values: readonly T[]): T {
  const value = values[0]
  if (value === undefined) throw new Error('Missing evaluation outcome')
  return value
}

/** Score one executor on its own. */
export async function scoreIndependent(
  environment: Environment,
  executor: StaticExecutor,
  telemetry: MetricSink | undefined,
  seed: string | undefined
): Promise<EvaluationOutcome> {
  const context = createBoundContext({ telemetry, rng: createRNG(seed) }, [
    executor,
  ])
  const fitness = await scoreOne(environment, executor, context)
  return first(await context.finalize([fitness]))
}

/** Score several unrelated executors, each with a context and seed of its own. */
export async function scoreIndependentBatch(
  environment: Environment,
  executors: StaticExecutor[],
  telemetry: MetricSink | undefined,
  seeds: IndependentEvaluationSeeds | undefined
): Promise<EvaluationOutcome[]> {
  const seedFor = independentSeeds(seeds, executors.length)
  const contexts = executors.map((executor, index) =>
    createBoundContext({ telemetry, rng: createRNG(seedFor(index)) }, [
      executor,
    ])
  )
  const scores = await scoreBatch(environment, executors, contexts)
  if (scores.length !== executors.length) {
    throw new Error(
      `Expected ${executors.length} independent fitness scores, received ${scores.length}`
    )
  }
  return await Promise.all(
    contexts.map(async (context, index) => {
      const fitness = scores[index]
      if (fitness === undefined) {
        throw new Error(`Missing independent fitness at index ${index}`)
      }
      return first(await context.finalize([fitness]))
    })
  )
}

/** Score executors that take part in one interaction, such as a match. */
export async function scoreGroup(
  environment: Environment,
  executors: StaticExecutor[],
  telemetry: MetricSink | undefined,
  seed: string | undefined
): Promise<EvaluationOutcome[]> {
  const context = createBoundContext(
    { telemetry, rng: createRNG(seed) },
    executors
  )
  if (environment.isAsync) {
    if (environment.evaluateGroupAsync == null) {
      throw missing('evaluateGroupAsync')
    }
    return await context.finalize(
      await environment.evaluateGroupAsync(executors, context)
    )
  }
  if (environment.evaluateGroup == null) {
    throw new Error('The environment does not implement evaluateGroup')
  }
  return await context.finalize(environment.evaluateGroup(executors, context))
}

function independentSeeds(
  seeds: IndependentEvaluationSeeds | undefined,
  count: number
): (index: number) => string | undefined {
  if (seeds == null || typeof seeds === 'string') {
    return (index) => `${seeds ?? ''}:independent:${index}`
  }
  if (seeds.length !== count) {
    throw new Error(
      `Expected ${count} independent seeds, received ${seeds.length}`
    )
  }
  return (index) => seeds[index]
}

async function scoreOne(
  environment: Environment,
  executor: StaticExecutor,
  context: BoundContext | undefined
): Promise<number> {
  if (!environment.isAsync) return environment.evaluate(executor, context)
  if (environment.evaluateAsync == null) throw missing('evaluateAsync')
  return await environment.evaluateAsync(executor, context)
}

async function scoreBatch(
  environment: Environment,
  executors: StaticExecutor[],
  contexts: BoundContext[]
): Promise<number[]> {
  if (!environment.isAsync) {
    return environment.evaluateBatch != null
      ? environment.evaluateBatch(executors, contexts)
      : executors.map((executor, index) =>
          environment.evaluate(executor, contexts[index])
        )
  }
  return environment.evaluateBatchAsync != null
    ? await environment.evaluateBatchAsync(executors, contexts)
    : await Promise.all(
        executors.map((executor, index) =>
          scoreOne(environment, executor, contexts[index])
        )
      )
}
