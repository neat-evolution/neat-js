import type { FitnessData, GenomeEntry } from '@neat-evolution/evaluator'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test, vi } from 'vitest'

import type { ParentEvaluationContext } from '../../src/ParentEvaluationContext.js'
import { IndividualStrategy } from '../../src/strategies/IndividualStrategy.js'

describe('IndividualStrategy', () => {
  test('should call evaluateIndependent for each genome', async () => {
    const dummyGenome = {} as unknown as GenomeEntry[2]

    const context = {
      evaluateIndependent: vi.fn(async (entry: GenomeEntry) => {
        return {
          speciesIndex: entry[0],
          organismIndex: entry[1],
          fitness: 1,
        }
      }),
      evaluateIndependentBatch: vi.fn(),
      evaluateGroup: vi.fn(),
      rng: createRNG('test'),
    } as unknown as ParentEvaluationContext

    const strategy = new IndividualStrategy()
    const genomeEntries: Array<GenomeEntry> = [
      [0, 0, dummyGenome],
      [0, 1, dummyGenome],
      [1, 0, dummyGenome],
    ]

    const results: FitnessData[] = []
    for await (const result of strategy.evaluate(context, genomeEntries)) {
      results.push(result)
    }

    expect(context.evaluateIndependent).toHaveBeenCalledTimes(3)
    expect(results).toHaveLength(3)
    expect(results[0]).toEqual([0, 0, 1.0])
    expect(results[1]).toEqual([0, 1, 1.0])
    expect(results[2]).toEqual([1, 0, 1.0])
  })

  test('settles in-flight evaluations when the consumer returns early', async () => {
    const dummyGenome = {} as unknown as GenomeEntry[2]
    let finishSecond: (() => void) | undefined
    const second = new Promise<void>((resolve) => {
      finishSecond = resolve
    })
    const context = {
      evaluateIndependent: vi.fn(async (entry: GenomeEntry) => {
        if (entry[1] === 1) await second
        return {
          speciesIndex: entry[0],
          organismIndex: entry[1],
          fitness: 1,
        }
      }),
      evaluateIndependentBatch: vi.fn(),
      evaluateGroup: vi.fn(),
      rng: createRNG('early-return'),
    } as unknown as ParentEvaluationContext
    const iterator = new IndividualStrategy()
      .evaluate(context, [
        [0, 0, dummyGenome],
        [0, 1, dummyGenome],
      ])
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
})
