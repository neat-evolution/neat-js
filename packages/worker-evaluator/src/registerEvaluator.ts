import type {
  AnyErasedAlgorithm,
  GenomeFactoryOptions,
  GenomeOptions,
  InitConfig,
} from '@neat-evolution/core'
import type { Environment } from '@neat-evolution/environment'
import {
  scoreGroup,
  scoreIndependent,
  scoreIndependentBatch,
} from '@neat-evolution/evaluator'
import {
  createExecutor as createDefaultExecutor,
  type Executor,
  type ExecutorFactory,
} from '@neat-evolution/executor'
import {
  createWorkerMetricSink,
  type MetricSink,
  type MetricSinkConfig,
} from '@neat-evolution/telemetry'
import type { HandlerBase } from '@neat-evolution/worker-runtime'

import {
  type EvaluateIndependentBatchPayload,
  type EvaluateIndependentBatchResult,
  recordMetrics,
  requestEvaluateGenome,
  requestEvaluateGroup,
  requestEvaluateIndependentBatch,
} from './actions.ts'
import { readMemoryUsage } from './readMemoryUsage.ts'

export interface EvaluatorParts {
  algorithm: AnyErasedAlgorithm
  environment: Environment
  /** Turns a phenotype into a network that runs. The standard executor by default. */
  createExecutor?: ExecutorFactory
  /** The algorithm's config data, from `population.configProvider.toJSON()`. */
  config: unknown
  genomeOptions: GenomeOptions
  initConfig: InitConfig
  /** What the main thread's metric sink wants, from `telemetry.toJSON()`. */
  metrics?: MetricSinkConfig
}

/** Lets a worker answer a `WorkerEvaluator` on the main thread. */
export function registerEvaluator(
  handler: HandlerBase,
  parts: EvaluatorParts
): void {
  const { algorithm, environment, genomeOptions, initConfig, metrics } = parts
  const createExecutor = parts.createExecutor ?? createDefaultExecutor
  const config = algorithm.createConfig(parts.config)
  const state = algorithm.createState()

  const hydrate = (genome: GenomeFactoryOptions): Executor =>
    createExecutor(
      algorithm.createPhenotype(
        algorithm.createGenome(config, state, genomeOptions, initConfig, genome)
      )
    )

  // Metrics go to the main thread in batches, and nobody waits for them.
  const telemetry =
    metrics == null || metrics.wantedMetrics.length === 0
      ? undefined
      : createWorkerMetricSink(metrics, (records) => {
          handler.send(recordMetrics({ records: [...records] }))
        })

  handler.register(requestEvaluateGenome, async (payload) => ({
    outcome: await scoreIndependent(
      environment,
      hydrate(payload.genomeOptions),
      telemetry,
      payload.seed
    ),
  }))

  handler.register(requestEvaluateGroup, async (payload) => ({
    outcomes: await scoreGroup(
      environment,
      payload.genomeOptions.map(hydrate),
      telemetry,
      payload.seed
    ),
  }))

  handler.register(requestEvaluateIndependentBatch, (payload) =>
    evaluatePage(payload, hydrate, environment, telemetry)
  )
}

async function evaluatePage(
  { genomeOptions, seed, seeds }: EvaluateIndependentBatchPayload,
  hydrate: (genome: GenomeFactoryOptions) => Executor,
  environment: Environment,
  telemetry: MetricSink | undefined
): Promise<EvaluateIndependentBatchResult> {
  if (seed != null && seeds != null) {
    throw new Error('Independent batch accepts either seed or seeds, not both')
  }
  const startedAt = performance.now()
  const memoryAtStart = readMemoryUsage()

  const executors = genomeOptions.map(hydrate)
  const evaluationStartedAt = performance.now()
  const memoryBeforeEvaluation = readMemoryUsage()

  const outcomes = await scoreIndependentBatch(
    environment,
    executors,
    telemetry,
    seeds ?? seed
  )
  const endedAt = performance.now()
  const memoryAtEnd = readMemoryUsage()
  const memory = [memoryAtStart, memoryBeforeEvaluation, memoryAtEnd]
  return {
    outcomes,
    performance: {
      itemCount: genomeOptions.length,
      maximumLiveExecutors: executors.length,
      executorCreationMs: evaluationStartedAt - startedAt,
      evaluationMs: endedAt - evaluationStartedAt,
      elapsedMs: endedAt - startedAt,
      rssStartBytes: memoryAtStart.rss,
      rssEndBytes: memoryAtEnd.rss,
      maxObservedRssBytes: Math.max(...memory.map(({ rss }) => rss)),
      heapUsedStartBytes: memoryAtStart.heapUsed,
      heapUsedEndBytes: memoryAtEnd.heapUsed,
      maxObservedHeapUsedBytes: Math.max(
        ...memory.map(({ heapUsed }) => heapUsed)
      ),
    },
  }
}
