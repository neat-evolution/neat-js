import type { AnyErasedAlgorithm } from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import type { Executor, StaticExecutor } from '@neat-evolution/executor'
import { createRNG } from '@neat-evolution/utils'
import {
  createInlineWorker,
  Dispatcher,
  WorkerPool,
} from '@neat-evolution/worker-runtime'
import { afterEach, describe, expect, test, vi } from 'vite-plus/test'

import {
  registerEvaluator,
  requestEvaluateGenome,
  requestEvaluateGroup,
  requestEvaluateIndependentBatch,
} from '../src/index.js'

const genome = { hiddenNodes: [], links: [] }
const dispatchers: Dispatcher[] = []

const createExecutor = vi.fn((): Executor => ({
  forward: () => new Float64Array(0),
  forwardBatch: () => [],
}))

function serve(environment: Partial<Environment>): Dispatcher {
  const algorithm = {
    createConfig: () => ({}),
    createState: () => ({}),
    createGenome: () => ({}),
    createPhenotype: () => ({}),
  } as unknown as AnyErasedAlgorithm
  const dispatcher = new Dispatcher(
    new WorkerPool({
      createWorker: () =>
        createInlineWorker((handler) => {
          registerEvaluator(handler, {
            algorithm,
            environment: {
              description: { inputs: 1, outputs: 1 },
              isAsync: false,
              evaluate: () => 1,
              toFactoryOptions: () => null,
              ...environment,
            },
            createExecutor,
            config: {},
            genomeOptions: {},
            initConfig: { inputs: 1, outputs: 1 },
          })
          handler.ready()
        }),
      threadCount: 1,
    })
  )
  dispatchers.push(dispatcher)
  return dispatcher
}

describe('registerEvaluator', () => {
  afterEach(async () => {
    vi.unstubAllGlobals()
    createExecutor.mockClear()
    await Promise.all(dispatchers.splice(0).map((d) => d.terminate()))
  })

  test('scores one genome with its seed', async () => {
    const { outcome } = await serve({
      evaluate: (_executor, context) => context?.rng?.gen() ?? -1,
    }).call(requestEvaluateGenome({ genomeOptions: genome, seed: 'one' }))

    expect(outcome.fitness).toBe(createRNG('one').gen())
  })

  test('scores a page with one vectorized call', async () => {
    let createdBefore = 0
    const evaluateBatch = vi.fn((executors: StaticExecutor[]) => {
      createdBefore = createExecutor.mock.calls.length
      return executors.map(() => 1)
    })
    const result = await serve({ evaluateBatch }).call(
      requestEvaluateIndependentBatch({ genomeOptions: [genome, genome] })
    )

    expect(evaluateBatch).toHaveBeenCalledTimes(1)
    expect(createdBefore).toBe(2)
    expect(result.outcomes).toHaveLength(2)
    expect(result.performance.maximumLiveExecutors).toBe(2)
  })

  test('gives each genome of a page its own context and seed', async () => {
    const contexts = new Set<unknown>()
    const seeds = ['first', 'second']
    const { outcomes } = await serve({
      evaluate: (_executor, context) => {
        contexts.add(context)
        return context?.rng?.gen() ?? -1
      },
    }).call(
      requestEvaluateIndependentBatch({
        genomeOptions: [genome, genome],
        seeds,
      })
    )

    expect(contexts.size).toBe(2)
    expect(outcomes.map(({ fitness }) => fitness)).toEqual(
      seeds.map((seed) => createRNG(seed).gen())
    )
  })

  test('scores a group in one interaction and keeps telemetry apart', async () => {
    const evaluateGroup = vi.fn<NonNullable<Environment['evaluateGroup']>>(
      (executors, context) => {
        executors.forEach((executor, index) => {
          context?.recordTelemetry?.(executor, 'participant', index)
        })
        return [5, 9]
      }
    )
    const { outcomes } = await serve({ evaluateGroup }).call(
      requestEvaluateGroup({ genomeOptions: [genome, genome] })
    )

    expect(evaluateGroup).toHaveBeenCalledTimes(1)
    expect(outcomes).toEqual([
      { fitness: 5, telemetry: { participant: 0 } },
      { fitness: 9, telemetry: { participant: 1 } },
    ])
  })

  test('rejects seeds that do not fit the page', async () => {
    const dispatcher = serve({})

    await expect(
      dispatcher.call(
        requestEvaluateIndependentBatch({
          genomeOptions: [genome],
          seed: 'shared',
          seeds: ['own'],
        })
      )
    ).rejects.toThrow('either seed or seeds')
    await expect(
      dispatcher.call(
        requestEvaluateIndependentBatch({ genomeOptions: [genome], seeds: [] })
      )
    ).rejects.toThrow('Expected 1 independent seeds, received 0')
  })

  test('runs in a browser worker, which has no process global', async () => {
    const dispatcher = serve({
      evaluateBatch: (executors) => {
        vi.stubGlobal('process', undefined)
        return executors.map(() => 1)
      },
    })
    const { performance: measured } = await dispatcher.call(
      requestEvaluateIndependentBatch({ genomeOptions: [genome] })
    )

    expect(measured.rssEndBytes).toBe(0)
    expect(measured.heapUsedEndBytes).toBe(0)
  })
})
