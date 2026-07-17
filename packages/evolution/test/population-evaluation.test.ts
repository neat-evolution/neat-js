import type { FitnessData } from '@neat-evolution/evaluator'
import { createRNG } from '@neat-evolution/utils'
import { describe, expect, test } from 'vitest'

import { Population } from '../src/Population.js'

function createEvaluationHarness(results: readonly FitnessData[]) {
  const genomes = [{ id: 'a' }, { id: 'b' }]
  const organisms = [
    { fitness: 7, genome: genomes[0] },
    { fitness: 8, genome: genomes[1] },
  ]
  const evaluator = {
    async *evaluate() {
      for (const result of results) yield result
    },
  }
  const population = {
    evaluator,
    evaluatorReady: Promise.resolve(),
    species: new Map([[0, { organisms }]]),
    *genomeEntries() {
      yield [0, 0, genomes[0]]
      yield [0, 1, genomes[1]]
    },
  }

  return { organisms, population }
}

async function evaluateHarness(
  population: ReturnType<typeof createEvaluationHarness>['population']
) {
  await Population.prototype.evaluate.call(
    population as never,
    createRNG('population-evaluation')
  )
}

describe('Population.evaluate', () => {
  test('commits a complete valid result set', async () => {
    const { organisms, population } = createEvaluationHarness([
      [0, 0, 1],
      [0, 1, 2],
    ])

    await evaluateHarness(population)

    expect(organisms.map(({ fitness }) => fitness)).toEqual([1, 2])
  })

  test.each([
    {
      label: 'unknown',
      results: [
        [0, 0, 1],
        [3, 0, 2],
      ] as FitnessData[],
      message: 'Unknown evaluation result for species 3, organism 0',
    },
    {
      label: 'duplicate',
      results: [
        [0, 0, 1],
        [0, 0, 2],
        [0, 1, 3],
      ] as FitnessData[],
      message: 'Duplicate evaluation result for species 0, organism 0',
    },
    {
      label: 'missing',
      results: [[0, 0, 1]] as FitnessData[],
      message: 'Missing evaluation result for species 0, organism 1',
    },
    {
      label: 'non-finite',
      results: [
        [0, 0, Number.NaN],
        [0, 1, 2],
      ] as FitnessData[],
      message: 'Fitness must be finite for species 0, organism 0',
    },
  ])('rejects $label results without partially committing fitness', async ({
    results,
    message,
  }) => {
    const { organisms, population } = createEvaluationHarness(results)

    await expect(evaluateHarness(population)).rejects.toThrow(message)
    expect(organisms.map(({ fitness }) => fitness)).toEqual([7, 8])
  })
})
