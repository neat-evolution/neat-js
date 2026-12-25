import {
  Activation,
  type AnyGenome,
  type GenomeEntry,
  type Phenotype,
  PhenotypeActionType,
  toFitnessData,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vite-plus/test'

import { LocalEvaluator } from '../src/LocalEvaluator.js'
import type { AnyAlgorithm } from '../src/types.js'

const phenotype: Phenotype = {
  length: 2,
  inputs: [0],
  outputs: [1],
  actions: [
    [PhenotypeActionType.Link, 0, 1, 0.5],
    [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
  ],
}

const algorithm = {
  createPhenotype: () => phenotype,
} as unknown as AnyAlgorithm

function createGenome(name: string): AnyGenome {
  return { name } as unknown as AnyGenome
}

function createEnvironment(options?: { groupCalls?: { count: number } }) {
  const evaluateOne = (
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number => {
    const output = executor.forward(new Float64Array([1]))
    context?.recordTelemetry?.(executor, 'mode', 'independent')
    return output[0] ?? 0
  }

  return {
    description: { inputs: 1, outputs: 1 },
    isAsync: false,
    evaluate: evaluateOne,
    evaluateGroup(executors, context) {
      if (options?.groupCalls != null) options.groupCalls.count++
      return executors.map((executor, index) => {
        context?.recordTelemetry?.(executor, 'participant', index)
        return index + 1
      })
    },
    toFactoryOptions: () => ({}),
  } satisfies Environment<Record<string, never>>
}

function entriesFor(genomes: AnyGenome[]): GenomeEntry[] {
  return genomes.map((genome, index) => [0, index, genome])
}

async function collect(
  evaluator: LocalEvaluator<unknown>,
  entries: GenomeEntry[]
) {
  const transaction = evaluator.evaluate(entries, createRNG('local-evaluator'))
  const fitness = []
  for await (const result of transaction) fitness.push(result)
  return { fitness, transaction }
}

describe('LocalEvaluator', () => {
  test('uses the executor factory it is given', async () => {
    const executor: StaticExecutor = {
      forward: () => new Float64Array([7]),
      forwardBatch: () => [],
    }
    const evaluator = new LocalEvaluator(algorithm, createEnvironment(), {
      createExecutor: () => executor,
    })

    const { fitness } = await collect(
      evaluator,
      entriesFor([createGenome('a')])
    )
    expect(fitness).toEqual([[0, 0, 7]])
  })

  test('names the method that an async environment is missing', async () => {
    const evaluator = new LocalEvaluator(algorithm, {
      ...createEnvironment(),
      isAsync: true,
    })

    await expect(
      collect(evaluator, entriesFor([createGenome('a')]))
    ).rejects.toThrow('does not implement evaluateAsync')
  })

  test('default independent schedule stages until explicit commit', async () => {
    const first = createGenome('first')
    const second = createGenome('second')
    const evaluator = new LocalEvaluator(algorithm, createEnvironment())

    const { fitness, transaction } = await collect(
      evaluator,
      entriesFor([first, second])
    )
    expect(fitness).toEqual([
      [0, 0, 0.5],
      [0, 1, 0.5],
    ])
    expect(evaluator.getTelemetry(first)).toBeUndefined()

    transaction.commit()
    expect(evaluator.getTelemetry(first)?.[0]?.values).toEqual({
      mode: 'independent',
    })
    expect(evaluator.getTelemetry(second)).toHaveLength(1)
  })

  test('early iterator return aborts every staged result', async () => {
    const first = createGenome('first')
    const second = createGenome('second')
    const evaluator = new LocalEvaluator(algorithm, createEnvironment())
    const transaction = evaluator.evaluate(
      entriesFor([first, second]),
      createRNG('local-abort')
    )

    for await (const _result of transaction) break

    expect(transaction.state).toBe('aborted')
    expect(evaluator.getTelemetry(first)).toBeUndefined()

    const retry = await collect(evaluator, entriesFor([first, second]))
    retry.transaction.commit()
    expect(evaluator.getTelemetry(first)).toHaveLength(1)
  })

  test('semantic group calls the environment once and correlates participants', async () => {
    const groupCalls = { count: 0 }
    const first = createGenome('first')
    const second = createGenome('second')
    const schedule: EvaluationSchedule = {
      async *evaluate(context, entries) {
        const results = await context.evaluateGroup(Array.from(entries))
        for (const result of results) yield toFitnessData(result)
      },
    }
    const evaluator = new LocalEvaluator(
      algorithm,
      createEnvironment({ groupCalls }),
      { schedule }
    )

    const { fitness, transaction } = await collect(
      evaluator,
      entriesFor([first, second])
    )
    transaction.commit()

    expect(groupCalls.count).toBe(1)
    expect(fitness).toEqual([
      [0, 0, 1],
      [0, 1, 2],
    ])
    expect(evaluator.getTelemetry(second)?.[0]?.values).toEqual({
      participant: 1,
    })
  })

  test('a non-finite score aborts the transaction', async () => {
    const genome = createGenome('failure')
    const environment = createEnvironment()
    environment.evaluate = () => Number.NaN
    const evaluator = new LocalEvaluator(algorithm, environment)

    const transaction = evaluator.evaluate(
      entriesFor([genome]),
      createRNG('non-finite')
    )
    await expect(async () => {
      for await (const _result of transaction) {
        // consume
      }
    }).rejects.toThrow('Fitness must be finite')
    expect(transaction.state).toBe('aborted')
  })
})
