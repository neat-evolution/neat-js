import { describe, expect, test } from 'vite-plus/test'

import type { EvaluationContext, GenomeEntry } from '../src/index.js'

describe('EvaluationContext', () => {
  const dummyGenome = {} as unknown as GenomeEntry[2]

  const resultFor = (entry: GenomeEntry, fitness: number) => ({
    speciesIndex: entry[0],
    organismIndex: entry[1],
    fitness,
  })

  test('separates independent, vectorized-independent, and group methods', () => {
    class TestContext implements EvaluationContext {
      async evaluateIndependent(entry: GenomeEntry) {
        return resultFor(entry, 1)
      }

      async evaluateIndependentBatch(entries: Array<GenomeEntry>) {
        return entries.map((entry) => resultFor(entry, 1))
      }

      async evaluateGroup(entries: Array<GenomeEntry>) {
        return entries.map((entry) => resultFor(entry, 2))
      }
    }

    const context = new TestContext()
    expect(typeof context.evaluateIndependent).toBe('function')
    expect(typeof context.evaluateIndependentBatch).toBe('function')
    expect(typeof context.evaluateGroup).toBe('function')
  })

  test('evaluateIndependent returns a correlated result', async () => {
    const context: EvaluationContext = {
      async evaluateIndependent(entry) {
        return resultFor(entry, 42.5)
      },
      async evaluateIndependentBatch(entries) {
        return entries.map((entry) => resultFor(entry, 1))
      },
      async evaluateGroup(entries) {
        return entries.map((entry) => resultFor(entry, 2))
      },
    }

    const entry: GenomeEntry = [2, 5, dummyGenome]
    const result = await context.evaluateIndependent(entry)

    expect(result).toEqual({
      speciesIndex: 2,
      organismIndex: 5,
      fitness: 42.5,
    })
  })

  test('evaluateIndependentBatch preserves input order', async () => {
    const context: EvaluationContext = {
      async evaluateIndependent(entry) {
        return resultFor(entry, 1)
      },
      async evaluateIndependentBatch(entries) {
        return entries.map((entry, index) => resultFor(entry, index * 10))
      },
      async evaluateGroup(entries) {
        return entries.map((entry) => resultFor(entry, 2))
      },
    }

    const batch: Array<GenomeEntry> = [
      [0, 1, dummyGenome],
      [0, 2, dummyGenome],
      [1, 0, dummyGenome],
    ]
    const results = await context.evaluateIndependentBatch(batch)

    expect(results).toHaveLength(3)
    expect(results.map(({ fitness }) => fitness)).toEqual([0, 10, 20])
  })
})
