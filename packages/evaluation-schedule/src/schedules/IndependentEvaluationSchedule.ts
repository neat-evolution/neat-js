import type {
  AnyGenome,
  EvaluationResult,
  FitnessData,
  GenomeEntries,
  GenomeEntry,
} from '@neat-evolution/core'
import { toFitnessData } from '@neat-evolution/core'
import {
  chooseWorkerPageSize,
  createWorkerPages,
} from '@neat-evolution/worker-runtime'
import type { EvaluationSchedule } from '../EvaluationSchedule.ts'
import type { EvaluationSchedulerContext } from '../EvaluationSchedulerContext.ts'

export interface IndependentEvaluationScheduleOptions {
  /** Optional override for the automatically selected transport page size. */
  pageSize?: number
  /** Use one generation seed for common-random-number evaluations. */
  seedMode?: 'per-organism' | 'shared'
}

export class IndependentEvaluationSchedule<
  G extends AnyGenome = AnyGenome,
> implements EvaluationSchedule<G> {
  public readonly pageSize: number | undefined
  public readonly seedMode: 'per-organism' | 'shared'

  constructor(options: IndependentEvaluationScheduleOptions = {}) {
    if (
      options.pageSize != null &&
      (!Number.isInteger(options.pageSize) || options.pageSize <= 0)
    ) {
      throw new RangeError('pageSize must be a positive integer')
    }
    this.pageSize = options.pageSize
    this.seedMode = options.seedMode ?? 'per-organism'
    if (this.seedMode !== 'per-organism' && this.seedMode !== 'shared') {
      throw new RangeError('seedMode must be "per-organism" or "shared"')
    }
  }

  async *evaluate(
    context: EvaluationSchedulerContext<G>,
    genomeEntries: GenomeEntries<G>
  ): AsyncIterable<FitnessData> {
    if (!Number.isInteger(context.parallelism) || context.parallelism <= 0) {
      throw new RangeError('parallelism must be a positive integer')
    }
    const entries = Array.from(genomeEntries) as Array<GenomeEntry<G>>
    const pageSize =
      this.pageSize != null
        ? this.pageSize
        : chooseWorkerPageSize(entries.length, context.parallelism)
    const pages = createWorkerPages(entries, pageSize)
    let organismIndex = 0
    const sharedSeed = context.rng.toSeed()
    const requests = pages.map((page) => ({
      entries: page,
      seeds: page.map(() =>
        this.seedMode === 'shared'
          ? sharedSeed
          : context.rng.derive(`organism:${organismIndex++}`).toSeed()
      ),
    }))
    const promises: Array<Promise<EvaluationResult[]> | undefined> = new Array(
      requests.length
    )
    let nextPageIndex = 0
    let stopped = false
    const launchNext = (): void => {
      if (stopped || nextPageIndex >= requests.length) return
      const pageIndex = nextPageIndex++
      const request = requests[pageIndex]
      if (request == null) throw new Error(`Missing page at index ${pageIndex}`)
      const promise = Promise.resolve().then(() =>
        context.evaluateIndependentBatch(request.entries, request.seeds)
      )
      promises[pageIndex] = promise
      void promise.then(launchNext, launchNext)
    }
    const initialPageCount = Math.min(context.parallelism, requests.length)
    for (let index = 0; index < initialPageCount; index++) {
      launchNext()
    }

    try {
      for (let index = 0; index < requests.length; index++) {
        const promise = promises[index]
        if (promise == null) {
          throw new Error(`Page ${index} was not scheduled`)
        }
        for (const result of await promise) yield toFitnessData(result)
      }
    } finally {
      stopped = true
      await Promise.allSettled(
        promises.filter(
          (promise): promise is Promise<EvaluationResult[]> => promise != null
        )
      )
    }
  }
}
