import {
  Activation,
  type AnyGenome,
  directGenomeParameterOwnership,
  type GenomeEntry,
  type GenomeUpdate,
  type Phenotype,
  PhenotypeActionType,
  toFitnessData,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { PartialEvaluationContext } from '@neat-evolution/evaluation-runtime'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import {
  isTrainableExecutor,
  type StaticExecutor,
} from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { LocalEvaluator } from '../src/LocalEvaluator.js'
import type { AnyAlgorithm } from '../src/types.js'
import { RuntimeTask } from './runtimeTask.js'

interface TestGenome {
  name: string
  applied: number
  clone(): TestGenome
}

function createGenome(name: string): TestGenome {
  return {
    name,
    applied: 0,
    clone() {
      return createGenome(`${name}:clone`)
    },
  }
}

const phenotype: Phenotype = {
  length: 2,
  inputs: [0],
  outputs: [1],
  parameterOwnership: directGenomeParameterOwnership('test', 0, [
    { kind: 'link-weight', fromNodeKey: 0, toNodeKey: 1 },
    { kind: 'node-bias', nodeKey: 1 },
  ]),
  actions: [
    [PhenotypeActionType.Link, 0, 1, 0.5],
    [PhenotypeActionType.Activation, 1, 0, Activation.Linear],
  ],
}

function createAlgorithm() {
  const applied: string[] = []
  const algorithm = {
    createPhenotype: () => phenotype,
    applyGenomeUpdate(genome: TestGenome, _update: GenomeUpdate) {
      genome.applied++
      applied.push(genome.name)
    },
  } as unknown as AnyAlgorithm
  return { algorithm, applied }
}

function createEnvironment(options?: { groupCalls?: { count: number } }) {
  const evaluateOne = (
    executor: StaticExecutor,
    context?: PartialEvaluationContext
  ): number => {
    if (!isTrainableExecutor(executor)) {
      throw new Error('Expected trainable executor')
    }
    const output = executor.forward(new Float64Array([1]))
    executor.backward(new Float64Array([1]), 0.1)
    context?.scheduleWriteback?.(executor)
    context?.recordTelemetry?.(executor, 'mode', 'independent')
    return output[0] ?? 0
  }

  return {
    description: { inputs: 1, outputs: 1 },
    isAsync: false,
    evaluate: evaluateOne,
    async evaluateAsync(executor, context) {
      return evaluateOne(executor, context)
    },
    evaluateGroup(executors, context) {
      if (options?.groupCalls != null) options.groupCalls.count++
      return executors.map((executor, index) => {
        if (!isTrainableExecutor(executor)) {
          throw new Error('Expected trainable executor')
        }
        executor.forward(new Float64Array([1]))
        executor.backward(new Float64Array([index + 1]), 0.1)
        context?.scheduleWriteback?.(executor)
        context?.recordTelemetry?.(executor, 'participant', index)
        return index + 1
      })
    },
    toFactoryOptions: () => ({}),
  } satisfies Environment<Record<string, never>>
}

function entriesFor(genomes: TestGenome[]): GenomeEntry[] {
  return genomes.map((genome, index) => [
    0,
    index,
    genome as unknown as AnyGenome,
  ])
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
  test('rehydrates local task runtime options through explicit modules', async () => {
    const { algorithm } = createAlgorithm()
    const evaluator = new LocalEvaluator<{ label: string }>(
      algorithm,
      new RuntimeTask({ label: 'original' }),
      {
        runtimeConfig: {
          taskModuleSpecifier: new URL('./runtimeTask.ts', import.meta.url)
            .href,
          executorModuleSpecifier: '@neat-evolution/executor/backprop',
          runtimeData: { marker: 'hydrated' },
        },
      }
    )

    await evaluator.initGenomeFactory()

    expect(evaluator.environment).toBeInstanceOf(RuntimeTask)
    expect((evaluator.environment as RuntimeTask).options).toEqual({
      label: 'original',
    })
    expect((evaluator.environment as RuntimeTask).runtimeOptions).toMatchObject(
      {
        marker: 'hydrated',
      }
    )
  })

  test('rejects local runtime hydration without a task module', async () => {
    const { algorithm } = createAlgorithm()
    const evaluator = new LocalEvaluator(algorithm, createEnvironment(), {
      runtimeConfig: {
        runtimeData: { marker: 'misconfigured' },
      },
    })

    await expect(evaluator.initGenomeFactory()).rejects.toThrow(
      'runtimeConfig.taskModuleSpecifier is required'
    )
  })

  test('default independent schedule stages until explicit commit', async () => {
    const first = createGenome('first')
    const second = createGenome('second')
    const { algorithm, applied } = createAlgorithm()
    const evaluator = new LocalEvaluator(algorithm, createEnvironment(), {
      runtimeConfig: {
        executorModuleSpecifier: '@neat-evolution/executor/backprop',
      },
    })
    await evaluator.initGenomeFactory()

    const { fitness, transaction } = await collect(
      evaluator,
      entriesFor([first, second])
    )
    expect(fitness).toHaveLength(2)
    expect([first.applied, second.applied]).toEqual([0, 0])
    expect(
      evaluator.getTelemetry(first as unknown as AnyGenome)
    ).toBeUndefined()

    transaction.commit()
    expect([first.applied, second.applied]).toEqual([1, 1])
    expect(applied).toEqual(['first:clone', 'second:clone', 'first', 'second'])
    expect(
      evaluator.getTelemetry(first as unknown as AnyGenome)?.[0]?.values
    ).toEqual({ mode: 'independent' })
  })

  test('early iterator return aborts every staged update', async () => {
    const first = createGenome('first')
    const second = createGenome('second')
    const { algorithm, applied } = createAlgorithm()
    const evaluator = new LocalEvaluator(algorithm, createEnvironment(), {
      runtimeConfig: {
        executorModuleSpecifier: '@neat-evolution/executor/backprop',
      },
    })
    await evaluator.initGenomeFactory()
    const transaction = evaluator.evaluate(
      entriesFor([first, second]),
      createRNG('local-abort')
    )

    for await (const _result of transaction) break

    expect(transaction.state).toBe('aborted')
    expect([first.applied, second.applied]).toEqual([0, 0])
    expect(applied).toEqual([])

    const retry = await collect(evaluator, entriesFor([first, second]))
    retry.transaction.commit()
    expect([first.applied, second.applied]).toEqual([1, 1])
    expect(applied).toEqual(['first:clone', 'second:clone', 'first', 'second'])
  })

  test('semantic group calls the environment once and preserves ownership', async () => {
    const groupCalls = { count: 0 }
    const first = createGenome('first')
    const second = createGenome('second')
    const { algorithm } = createAlgorithm()
    const schedule: EvaluationSchedule = {
      async *evaluate(context, entries) {
        const results = await context.evaluateGroup(Array.from(entries))
        for (const result of results) yield toFitnessData(result)
      },
    }
    const evaluator = new LocalEvaluator(
      algorithm,
      createEnvironment({ groupCalls }),
      {
        schedule,
        runtimeConfig: {
          executorModuleSpecifier: '@neat-evolution/executor/backprop',
        },
      }
    )
    await evaluator.initGenomeFactory()

    const { transaction } = await collect(
      evaluator,
      entriesFor([first, second])
    )
    transaction.commit()

    expect(groupCalls.count).toBe(1)
    expect([first.applied, second.applied]).toEqual([1, 1])
    expect(
      evaluator.getTelemetry(second as unknown as AnyGenome)?.[0]?.values
    ).toEqual({ participant: 1 })
  })

  test('a finalizer failure aborts before writeback capture', async () => {
    const genome = createGenome('failure')
    const { algorithm, applied } = createAlgorithm()
    const environment = createEnvironment()
    const evaluate = environment.evaluate
    environment.evaluate = (executor, context) => {
      const fitness = evaluate(executor, context)
      context?.scheduleEvaluationFinalizer?.(executor, () => {
        throw new Error('finalizer failed')
      })
      return fitness
    }
    const evaluator = new LocalEvaluator(algorithm, environment, {
      runtimeConfig: {
        executorModuleSpecifier: '@neat-evolution/executor/backprop',
      },
    })
    await evaluator.initGenomeFactory()

    const transaction = evaluator.evaluate(
      entriesFor([genome]),
      createRNG('finalizer-failure')
    )
    await expect(async () => {
      for await (const _result of transaction) {
        // consume
      }
    }).rejects.toThrow('finalizer failed')
    expect(transaction.state).toBe('aborted')
    expect(applied).toEqual([])
  })
})
