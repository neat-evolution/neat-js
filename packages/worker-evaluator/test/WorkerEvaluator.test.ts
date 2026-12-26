import {
  Activation,
  type AnyErasedAlgorithm,
  type AnyGenome,
  type GenomeEntry,
  type Phenotype,
  PhenotypeActionType,
  toFitnessData,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { EvaluationSchedule } from '@neat-evolution/evaluation-schedule'
import type { Executor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import {
  createInlineWorker,
  Dispatcher,
  WorkerPool,
} from '@neat-evolution/worker-runtime'
import { afterEach, describe, expect, test } from 'vite-plus/test'

import { registerEvaluator, WorkerEvaluator } from '../src/index.ts'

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
  createConfig: () => ({}),
  createState: () => ({}),
  createGenome: () => ({}),
  createPhenotype: () => phenotype,
} as unknown as AnyErasedAlgorithm

const genomeData = { hiddenNodes: [], links: [] }

function createGenome(name: string): AnyGenome {
  return { name, toFactoryOptions: () => genomeData } as unknown as AnyGenome
}

const dispatchers: Dispatcher[] = []

/** An evaluator with one worker, which runs in this thread. */
function createEvaluator(
  environment: Environment,
  options: {
    schedule?: EvaluationSchedule
    createExecutor?: () => Executor
  } = {}
) {
  const { schedule, createExecutor } = options
  const dispatcher = new Dispatcher(
    new WorkerPool({
      createWorker: () =>
        createInlineWorker((handler) => {
          registerEvaluator(handler, {
            algorithm,
            environment,
            config: {},
            genomeOptions: {},
            initConfig: environment.description,
            ...(createExecutor != null ? { createExecutor } : {}),
          })
          handler.ready()
        }),
      threadCount: 1,
    })
  )
  dispatchers.push(dispatcher)
  return new WorkerEvaluator(environment, {
    dispatcher,
    ...(schedule != null ? { schedule } : {}),
  })
}

function createEnvironment(options?: {
  groupCalls?: { count: number }
}): Environment {
  const evaluateOne: Environment['evaluate'] = (executor, context) => {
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
  }
}

function entriesFor(genomes: AnyGenome[]): GenomeEntry[] {
  return genomes.map((genome, index) => [0, index, genome])
}

async function collect(evaluator: WorkerEvaluator, entries: GenomeEntry[]) {
  const transaction = evaluator.evaluate(entries, createRNG('evaluator'))
  const fitness = []
  for await (const result of transaction) fitness.push(result)
  return { fitness, transaction }
}

describe('WorkerEvaluator', () => {
  afterEach(async () => {
    await Promise.all(dispatchers.splice(0).map((d) => d.terminate()))
  })

  test('uses the executor factory it is given', async () => {
    const executor: Executor = {
      forward: () => new Float64Array([7]),
      forwardBatch: () => [],
    }
    const evaluator = createEvaluator(createEnvironment(), {
      createExecutor: () => executor,
    })

    const { fitness } = await collect(
      evaluator,
      entriesFor([createGenome('a')])
    )
    expect(fitness).toEqual([[0, 0, 7]])
  })

  test('names the method that an async environment is missing', async () => {
    const evaluator = createEvaluator({
      ...createEnvironment(),
      isAsync: true,
    })

    await expect(
      collect(evaluator, entriesFor([createGenome('a')]))
    ).rejects.toThrow('does not implement evaluateAsync')
  })

  test('waits for an async environment', async () => {
    const evaluator = createEvaluator({
      ...createEnvironment(),
      isAsync: true,
      evaluateAsync: async (executor) => {
        await Promise.resolve()
        return (executor.forward([1])[0] ?? 0) * 2
      },
    })

    const { fitness } = await collect(
      evaluator,
      entriesFor([createGenome('a'), createGenome('b')])
    )
    expect(fitness).toEqual([
      [0, 0, 1],
      [0, 1, 1],
    ])
  })

  test('default independent schedule stages until explicit commit', async () => {
    const first = createGenome('first')
    const second = createGenome('second')
    const evaluator = createEvaluator(createEnvironment())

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
    const evaluator = createEvaluator(createEnvironment())
    const transaction = evaluator.evaluate(
      entriesFor([first, second]),
      createRNG('abort')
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
    const evaluator = createEvaluator(createEnvironment({ groupCalls }), {
      schedule,
    })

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
    const evaluator = createEvaluator(environment)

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
