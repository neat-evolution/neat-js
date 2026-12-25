import type { FitnessData, GenomeEntry } from '@neat-evolution/core'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vite-plus/test'

import type { EvaluationSchedulerContext } from '../../src/EvaluationSchedulerContext.js'
import { IndependentEvaluationSchedule } from '../../src/schedules/IndependentEvaluationSchedule.js'

function createEntries(count: number): GenomeEntry[] {
  return Array.from({ length: count }, (_, index) => [
    Math.floor(index / 10),
    index % 10,
    { index } as unknown as GenomeEntry[2],
  ])
}

describe('IndependentEvaluationSchedule', () => {
  test('dispatches stable pages with the original per-organism seeds', async () => {
    const pageSizes: number[] = []
    const pageSeeds: Array<readonly (string | undefined)[]> = []
    const rng = createRNG('paged-individual')
    const expectedRng = createRNG('paged-individual')
    const context = {
      evaluateIndependent: vi.fn(),
      evaluateIndependentBatch: vi.fn(
        async (
          entries: GenomeEntry[],
          seeds?: string | readonly (string | undefined)[]
        ) => {
          pageSizes.push(entries.length)
          if (!Array.isArray(seeds)) throw new Error('Expected explicit seeds')
          pageSeeds.push(seeds)
          return entries.map((entry) => ({
            speciesIndex: entry[0],
            organismIndex: entry[1],
            fitness: Number((entry[2] as unknown as { index: number }).index),
          }))
        }
      ),
      evaluateGroup: vi.fn(),
      parallelism: 3,
      rng,
    } as unknown as EvaluationSchedulerContext

    const results: FitnessData[] = []
    for await (const result of new IndependentEvaluationSchedule().evaluate(
      context,
      createEntries(19)
    )) {
      results.push(result)
    }

    expect(pageSizes).toEqual([4, 4, 4, 4, 3])
    expect(pageSeeds.flat()).toEqual(
      Array.from({ length: 19 }, (_, index) =>
        expectedRng.derive(`organism:${index}`).toSeed()
      )
    )
    expect(context.evaluateIndependent).not.toHaveBeenCalled()
    expect(results.map(([, , fitness]) => fitness)).toEqual(
      Array.from({ length: 19 }, (_, index) => index)
    )
  })

  test('can dispatch one shared generation seed to every organism', async () => {
    const pageSeeds: Array<readonly (string | undefined)[]> = []
    const rng = createRNG('shared-generation')
    const context = {
      evaluateIndependent: vi.fn(),
      evaluateIndependentBatch: vi.fn(
        async (
          entries: GenomeEntry[],
          seeds?: string | readonly (string | undefined)[]
        ) => {
          if (!Array.isArray(seeds)) throw new Error('Expected explicit seeds')
          pageSeeds.push(seeds)
          return entries.map((entry) => ({
            speciesIndex: entry[0],
            organismIndex: entry[1],
            fitness: 1,
          }))
        }
      ),
      evaluateGroup: vi.fn(),
      parallelism: 2,
      rng,
    } as unknown as EvaluationSchedulerContext

    for await (const _result of new IndependentEvaluationSchedule({
      pageSize: 2,
      seedMode: 'shared',
    }).evaluate(context, createEntries(5))) {
      // Consume all pages.
    }

    expect(pageSeeds.flat()).toEqual(
      Array.from({ length: 5 }, () => rng.toSeed())
    )
  })

  test('yields pages and entries in input order when later pages finish first', async () => {
    const entries = createEntries(4)
    let finishFirst: (() => void) | undefined
    const firstPage = new Promise<void>((resolve) => {
      finishFirst = resolve
    })
    let calls = 0
    const context = {
      evaluateIndependent: vi.fn(),
      evaluateIndependentBatch: vi.fn(async (page: GenomeEntry[]) => {
        const call = calls++
        if (call === 0) await firstPage
        return page.map((entry) => ({
          speciesIndex: entry[0],
          organismIndex: entry[1],
          fitness: Number((entry[2] as unknown as { index: number }).index),
        }))
      }),
      evaluateGroup: vi.fn(),
      parallelism: 2,
      rng: createRNG('ordered-pages'),
    } as unknown as EvaluationSchedulerContext
    const iterator = new IndependentEvaluationSchedule({ pageSize: 2 })
      .evaluate(context, entries)
      [Symbol.asyncIterator]()

    let settled = false
    const first = iterator.next().then((result) => {
      settled = true
      return result
    })
    await vi.waitFor(() => expect(calls).toBe(2))
    await Promise.resolve()
    expect(settled).toBe(false)
    finishFirst?.()

    const results = [await first]
    results.push(
      await iterator.next(),
      await iterator.next(),
      await iterator.next()
    )
    expect(results.map(({ value }) => value?.[2])).toEqual([0, 1, 2, 3])
  })

  test('keeps no more than one active page per evaluation lane', async () => {
    const entries = createEntries(8)
    const releases: Array<() => void> = []
    let active = 0
    let maximumActive = 0
    let calls = 0
    const context = {
      evaluateIndependent: vi.fn(),
      evaluateIndependentBatch: vi.fn(async (page: GenomeEntry[]) => {
        calls++
        active++
        maximumActive = Math.max(maximumActive, active)
        await new Promise<void>((resolve) => releases.push(resolve))
        active--
        return page.map((entry) => ({
          speciesIndex: entry[0],
          organismIndex: entry[1],
          fitness: Number((entry[2] as unknown as { index: number }).index),
        }))
      }),
      evaluateGroup: vi.fn(),
      parallelism: 2,
      rng: createRNG('bounded-pages'),
    } as unknown as EvaluationSchedulerContext
    const results: FitnessData[] = []
    const evaluation = (async () => {
      for await (const result of new IndependentEvaluationSchedule({
        pageSize: 2,
      }).evaluate(context, entries)) {
        results.push(result)
      }
    })()

    await vi.waitFor(() => expect(calls).toBe(2))
    expect(maximumActive).toBe(2)
    releases.shift()?.()
    await vi.waitFor(() => expect(calls).toBe(3))
    expect(maximumActive).toBe(2)
    releases.shift()?.()
    await vi.waitFor(() => expect(calls).toBe(4))
    expect(maximumActive).toBe(2)
    releases.shift()?.()
    releases.shift()?.()

    await evaluation
    expect(maximumActive).toBe(2)
    expect(results.map(([, , fitness]) => fitness)).toEqual(
      Array.from({ length: 8 }, (_, index) => index)
    )
  })

  test('settles in-flight pages when the consumer returns early', async () => {
    const entries = createEntries(4)
    let finishSecond: (() => void) | undefined
    const secondPage = new Promise<void>((resolve) => {
      finishSecond = resolve
    })
    let calls = 0
    const context = {
      evaluateIndependent: vi.fn(),
      evaluateIndependentBatch: vi.fn(async (page: GenomeEntry[]) => {
        if (calls++ === 1) await secondPage
        return page.map((entry) => ({
          speciesIndex: entry[0],
          organismIndex: entry[1],
          fitness: 1,
        }))
      }),
      evaluateGroup: vi.fn(),
      parallelism: 2,
      rng: createRNG('early-return-pages'),
    } as unknown as EvaluationSchedulerContext
    const iterator = new IndependentEvaluationSchedule({ pageSize: 2 })
      .evaluate(context, entries)
      [Symbol.asyncIterator]()

    await expect(iterator.next()).resolves.toMatchObject({ done: false })
    let returned = false
    const returnPromise = iterator.return?.().then(() => {
      returned = true
    })
    await Promise.resolve()
    expect(returned).toBe(false)

    finishSecond?.()
    await returnPromise
    expect(returned).toBe(true)
  })

  test('rejects an unusable page size', () => {
    expect(() => new IndependentEvaluationSchedule({ pageSize: 0 })).toThrow(
      'pageSize must be a positive integer'
    )
  })

  test('rejects an unusable seed mode', () => {
    expect(
      () =>
        new IndependentEvaluationSchedule({
          seedMode: 'invalid' as 'shared',
        })
    ).toThrow('seedMode')
  })
})
